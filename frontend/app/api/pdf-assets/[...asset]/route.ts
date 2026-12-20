import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ocrAssets = new Map([
  ['ocr/worker.min.js', 'tesseract.js/dist/worker.min.js'],
  ['ocr/tesseract-core-lstm.wasm.js', 'tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['ocr/tesseract-core-simd-lstm.wasm.js', 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js'],
  ['ocr/kor.traineddata.gz', '@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz'],
  ['ocr/eng.traineddata.gz', '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'],
]);

// PDF.js의 워커와 한글 문자 매핑 등은 설치된 라이브러리와 같은 버전을 사용한다.
export async function GET(_request: Request, { params }: { params: Promise<{ asset: string[] }> }) {
  const { asset } = await params;
  const file = asset.join('/');
  const ocrPath = ocrAssets.get(file);
  if (
    !ocrPath &&
    !/^(build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+\.bcmap|standard_fonts\/[\w.-]+\.(pfb|ttf)|wasm\/[\w.-]+\.(wasm|js))$/.test(
      file
    )
  ) {
    return new Response(null, { status: 404 });
  }
  try {
    const data = await readFile(
      path.join(process.cwd(), 'node_modules', ocrPath ?? `pdfjs-dist/${file}`)
    );
    const type = file.endsWith('js')
      ? 'text/javascript'
      : file.endsWith('.wasm')
        ? 'application/wasm'
        : 'application/octet-stream';
    return new Response(new Uint8Array(data), {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
