import type { PDFPageProxy } from 'pdfjs-dist';
import type { Line, Worker, PSM as PageMode } from 'tesseract.js';

import { filterPageFurniture, type PdfLine } from './pdfMarkdown';

export async function createPdfOcr(assets: string) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const options = {
    workerPath: assets + '/worker.min.js',
    workerBlobURL: false,
    corePath: assets,
    langPath: assets,
    errorHandler: (error: unknown) => console.error('PDF OCR', error),
  };
  async function start(languages: string, mode: PageMode) {
    const worker = await createWorker(languages, OEM.LSTM_ONLY, options);
    try {
      await worker.setParameters({ tessedit_pageseg_mode: mode });
      return worker;
    } catch (error) {
      await worker.terminate();
      throw error;
    }
  }

  const primary = await start('kor+eng', PSM.SINGLE_BLOCK);
  let korean: Worker | undefined;
  return {
    primary,
    async retry() {
      korean ??= await start('kor', PSM.SINGLE_LINE);
      return korean;
    },
    terminate: () => Promise.all([primary.terminate(), korean?.terminate()]),
  };
}

type PdfOcr = Awaited<ReturnType<typeof createPdfOcr>>;

// 같은 제목을 겹쳐 읽은 경우에만 더 긴 줄을 남긴다.
function distinctLines(lines: Line[]) {
  const result: Line[] = [];
  for (const line of lines) {
    const prev = result.at(-1);
    if (prev) {
      const a = prev.bbox;
      const b = line.bbox;
      const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      const first = prev.text.replace(/\s/g, '');
      const second = line.text.replace(/\s/g, '');
      if (
        overlap > 0.8 * Math.min(a.y1 - a.y0, b.y1 - b.y0) &&
        a.x1 > b.x0 &&
        b.x1 > a.x0 &&
        (first.includes(second) || second.includes(first))
      ) {
        if (second.length > first.length) result[result.length - 1] = line;
        continue;
      }
    }
    result.push(line);
  }
  return result;
}

// 글머리 기호는 한글이나 숫자로 오인되기 쉬워 모양과 뒤쪽 공백도 확인한다.
function listMarker(line: Line, canvas: HTMLCanvasElement) {
  if (!/^(?:니|디|ㅁ|ㅇㅇ?|[oO0Qa])\s/.test(line.text.trim())) return;
  const { x0, y0, y1 } = line.bbox;
  const h = y1 - y0;
  const w = Math.ceil(h * 1.6);
  const pixels = canvas.getContext('2d')?.getImageData(x0, y0, w, h).data;
  if (!pixels) return;
  let width = 0;
  let maxInk = 0;
  for (let x = 0; x < w; x++) {
    let ink = 0;
    for (let y = 0; y < h; y++) {
      if (pixels[(y * w + x) * 4] < 120) ink++;
    }
    if (!ink) continue;
    if (x - width >= h * 0.45) break;
    width = x + 1;
    maxInk = Math.max(maxInk, ink);
  }
  if (width < h * 0.55 || width > h || maxInk < width * 0.3) return;
  return maxInk > width * 0.75 ? '□' : '○';
}

// 한글 위주 페이지에서 신뢰도가 낮은 영문 조각만 원본 픽셀로 다시 읽는다.
async function retryKorean(line: Line, canvas: HTMLCanvasElement, ocr: PdfOcr) {
  const text = line.text.trim();
  const url = text.search(/https?:\/\//i);
  if (url === 0 || /%[0-9a-f]{2}/i.test(text)) return text;
  const words = line.words;
  const suspect = words.filter(
    (w) => w.confidence < 55 && /[a-z]/i.test(w.text) && !/[/:%.]/.test(w.text)
  );
  if (!suspect.length) return text;
  const first = suspect[0];
  const last = suspect[suspect.length - 1];
  const start = text.indexOf(first.text);
  const end = text.lastIndexOf(last.text) + last.text.length;
  if (url >= 0 && end > url) return text;
  if (start < 0 || end <= start || /[/:%.]/.test(text.slice(start, end))) return text;
  const { y0, y1 } = line.bbox;
  let x = first.bbox.x0;
  // 컬러 파일 아이콘이 첫 단어로 인식된 경우, 아이콘 오른쪽부터 다시 읽는다.
  const h = y1 - y0;
  const extension = words.at(-1);
  const pdfName = extension && /^\.?pdf$/i.test(extension.text) && line.confidence < 70;
  const sample = pdfName && canvas.getContext('2d')?.getImageData(x, y0, h * 2, h);
  let iconEnd = 0;
  if (sample) {
    for (let i = 0; i < sample.data.length; i += 4) {
      const [r, g, b] = [sample.data[i], sample.data[i + 1], sample.data[i + 2]];
      if (r > 170 && g < 120 && b < 120) iconEnd = Math.max(iconEnd, ((i / 4) % sample.width) + 1);
    }
    if (iconEnd) x += iconEnd + Math.round(h * 0.1);
  }
  const right = pdfName && iconEnd ? extension.bbox.x0 : last.bbox.x1;
  const width = right - x;
  const height = y1 - y0;
  if (width < height || height <= 0) return text;
  const crop = document.createElement('canvas');
  crop.width = width + 20;
  crop.height = height + 16;
  try {
    const ctx = crop.getContext('2d');
    if (!ctx) return text;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, crop.width, crop.height);
    ctx.drawImage(canvas, x, y0, width, height, 10, 8, width, height);
    const worker = await ocr.retry();
    const { data } = await worker.recognize(crop);
    const candidate = data.text.trim();
    if (data.confidence < 72 || !/[가-힣]{2}/.test(candidate) || /[^가-힣\s.]/.test(candidate))
      return text;
    if (pdfName && iconEnd) {
      return (
        text.slice(0, start) +
        candidate.replace(/\.$/, '') +
        '.' +
        extension.text.replace(/^\./, '')
      );
    }
    return text.slice(0, start) + candidate + text.slice(end);
  } catch {
    return text;
  } finally {
    crop.width = crop.height = 0;
  }
}

export async function recognizePage(page: PDFPageProxy, ocr: PdfOcr) {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, 3400 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport, background: '#fff' }).promise;
    const { data } = await ocr.primary.recognize(canvas, {}, { blocks: true });
    const lines = distinctLines(
      (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    );
    const hangul = data.text.match(/[가-힣]/g)?.length ?? 0;
    const korean = hangul >= 5 && hangul >= (data.text.match(/[A-Za-z]/g)?.length ?? 0) * 0.5;
    const rows: PdfLine[] = [];
    for (const line of lines) {
      const marker = listMarker(line, canvas);
      let raw = korean ? await retryKorean(line, canvas, ocr) : line.text;
      if (marker) raw = raw.trim().replace(/^\S+\s+/, marker + ' ');
      const text = raw
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/([가-힣]) (?:_+ )+(?=[가-힣])/g, '$1 ');
      if (!text) continue;
      const { x0, x1, y0, y1 } = line.bbox;
      rows.push({
        runs: [{ text, bold: false }],
        x: x0 / scale,
        right: x1 / scale,
        y: (canvas.height - y1) / scale,
        size: (y1 - y0) / scale,
        position: 1 - y1 / canvas.height,
        width: base.width,
        page: page.pageNumber,
      });
    }
    return filterPageFurniture(joinEncodedUrls(rows));
  } finally {
    canvas.width = canvas.height = 0;
  }
}

// URL 인코딩 중간의 OCR 공백과 줄바꿈만 복구한다. 일반 문장의 공백은 유지한다.
export function joinEncodedUrls(rows: PdfLine[]) {
  const result: PdfLine[] = [];
  for (const row of rows) {
    const text = row.runs[0].text;
    const previous = result.at(-1);
    const last = previous?.runs[0].text ?? '';
    if (
      previous &&
      /^https?:\/\/\S*%/i.test(last) &&
      /^(?:%[\da-f]{2}|[\da-f]{1,2}[_%])/i.test(text) &&
      /^[\w%./+ -]+$/.test(text) &&
      Math.abs(previous.x - row.x) < row.size
    ) {
      previous.runs[0].text += text.replace(/\s+(?=%)/g, '');
      previous.y = row.y;
      previous.right = row.right;
      continue;
    }
    if (/^https?:\/\/\S*%/i.test(text)) row.runs[0].text = text.replace(/\s+(?=%[a-f\d]{2})/gi, '');
    result.push(row);
  }
  return result;
}
