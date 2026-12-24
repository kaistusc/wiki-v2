import { basePath } from '@/lib/siteMode';
import type { PDFPageProxy } from 'pdfjs-dist';

import { createPdfOcr, recognizePage } from './pdfOcr';
import { escapeDateLine } from './markdownDates';
import { needsOcr, pdfMarkdown, readPdfLines, type PdfLine } from './pdfMarkdown';

export type PdfMode = 'original' | 'markdown';
export type PdfDraft =
  | { mode: 'original'; preview: File }
  | { mode: 'markdown'; body: string; emptyPages: number[]; ocrPages: number[] };

async function firstPageJpeg(page: PDFPageProxy) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(1280 / base.width, 2000 / base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport, background: '#fff' }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9)
    );
    if (!blob) throw new Error('JPG 미리보기를 만들 수 없습니다.');
    return new File([blob], 'preview.jpg', { type: 'image/jpeg' });
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function preparePdf(
  file: File,
  mode: PdfMode,
  progress: (message: string) => void
): Promise<PdfDraft> {
  const assets = new URL(basePath + '/api/pdf-assets/', window.location.origin).href;
  // PDF.js와 워커를 번들러 변환 없이 같은 버전의 ES 모듈로 로드한다.
  const pdfjs: typeof import('pdfjs-dist') = await import(
    /* webpackIgnore: true */ /* turbopackIgnore: true */ assets + 'build/pdf.min.mjs'
  );
  pdfjs.GlobalWorkerOptions.workerSrc = assets + 'build/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: assets + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/',
    wasmUrl: assets + 'wasm/',
    isEvalSupported: false,
  });
  let worker: Awaited<ReturnType<typeof createPdfOcr>> | undefined;
  try {
    const pdf = await task.promise;
    if (mode === 'original') {
      return { mode, preview: await firstPageJpeg(await pdf.getPage(1)) };
    }
    const lines: PdfLine[] = [];
    const ocrPages: number[] = [];
    const emptyPages: number[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      progress(`${i} / ${pdf.numPages}쪽 변환 중…`);
      const page = await pdf.getPage(i);
      try {
        let rows = await readPdfLines(page, pdfjs.OPS).catch(() => []);
        if (needsOcr(rows)) {
          progress(`${i} / ${pdf.numPages}쪽 · 문자 인식(OCR) 중…`);
          try {
            worker ??= await createPdfOcr(assets + 'ocr');
            rows = await recognizePage(page, worker);
            if (rows.length) ocrPages.push(i);
          } catch (cause) {
            throw new Error(
              `${i}쪽 문자 인식에 실패했습니다. 다시 시도하거나 PDF 원본으로 올려주세요.`,
              { cause }
            );
          }
        }
        if (rows.length) lines.push(...rows);
        else emptyPages.push(i);
      } finally {
        page.cleanup();
      }
    }
    const body = pdfMarkdown(lines).split('\n').map(escapeDateLine).join('\n');
    if (!body) throw new Error('문자를 인식하지 못했습니다. PDF 원본으로 올려주세요.');
    return { mode, body, emptyPages, ocrPages };
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error('암호 보호를 해제한 PDF를 선택해주세요.');
    if (error instanceof Error && error.name === 'InvalidPDFException')
      throw new Error('올바른 PDF 파일을 선택해주세요.');
    throw error;
  } finally {
    await Promise.all([worker?.terminate(), task.destroy()]);
  }
}
