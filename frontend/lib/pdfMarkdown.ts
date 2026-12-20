import type { PDFPageProxy } from 'pdfjs-dist';

type Run = { text: string; bold: boolean };
export type PdfLine = {
  runs: Run[];
  size: number;
  x: number;
  y: number;
  right: number;
  page: number;
  width: number;
  position: number;
};

export function escapeMarkdown(text: string) {
  return text.replace(/[\\`*_{}[\]<>~|&]/g, '\\$&');
}

function addRun(runs: Run[], text: string, bold: boolean) {
  const last = runs.at(-1);
  if (last && (last.bold === bold || !text.trim())) last.text += text;
  else runs.push({ text, bold });
}

function plain(line: PdfLine) {
  return line.runs
    .map((run) => run.text)
    .join('')
    .trim();
}

type TextOps = Pick<typeof import('pdfjs-dist').OPS, 'save' | 'restore' | 'setFont' | 'showText'>;

// 한글 대체 글꼴에는 굵기가 없고 영문과 공백만 굵은 글꼴인 PDF가 있다.
// PDF.js의 getTextContent는 공백에 앞 글자의 글꼴을 붙이므로 그리기 명령을 대조한다.
function restoreFallbackBold(
  lines: PdfLine[],
  operators: Awaited<ReturnType<PDFPageProxy['getOperatorList']>>,
  ops: TextOps,
  boldFonts: Set<string>
) {
  const boldSpaces = new Set<number>();
  const stack: boolean[] = [];
  let bold = false;
  let text = '';
  for (const [i, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[i];
    if (op === ops.save) stack.push(bold);
    else if (op === ops.restore) bold = stack.pop() ?? false;
    else if (op === ops.setFont) bold = boldFonts.has(args[0]);
    else if (op === ops.showText && Array.isArray(args[0])) {
      for (const glyph of args[0]) {
        if (!glyph?.unicode) continue;
        for (const ch of glyph.unicode) {
          if (!/\s/.test(ch)) text += ch;
          else if (bold) boldSpaces.add(text.length);
        }
      }
    }
  }
  if (!boldSpaces.size) return;
  // 페이지에서 글자 순서가 다르면 엉뚱한 위치에 강조를 붙이지 않는다.
  if (text !== lines.map(plain).join('').replace(/\s/g, '')) return;
  let offset = 0;
  for (const line of lines) {
    const value = plain(line);
    const start = offset;
    offset += value.replace(/\s/g, '').length;
    if (
      !/[가-힣]/.test(value) ||
      value.length > 80 ||
      line.runs.some((run) => !run.bold && /[a-zA-Z0-9]/.test(run.text))
    )
      continue;
    const words = value.split(/\s+/);
    let pos = start;
    if (
      words.length > 1 &&
      words.slice(0, -1).every((word) => {
        pos += word.length;
        return boldSpaces.has(pos);
      })
    )
      line.runs = [{ text: value, bold: true }];
  }
}

export async function readPdfLines(page: PDFPageProxy, ops?: TextOps) {
  const { items, styles } = await page.getTextContent();
  // 텍스트 추출만 하면 글꼴 이름이 sans-serif 등으로 대체될 수 있다.
  // 그리기 명령을 읽으면 PDF.js의 글꼴 객체에 원래 이름이 등록된다.
  // 그리기 명령을 해석하지 못해도 이미 추출한 텍스트는 보존한다.
  const operators = await page.getOperatorList().catch(() => null);
  const boldFonts = new Set<string>();
  for (const [id, style] of Object.entries(styles)) {
    const font = page.commonObjs.has(id) ? page.commonObjs.get(id) : undefined;
    const name = (font?.name || style.fontFamily).replace(/^[A-Z]{6}\+/, '');
    if (font?.bold || font?.black || /bold|heavy|black|demi|굵게|[-_](bd|[789]00)$/i.test(name)) {
      boldFonts.add(id);
    }
  }

  const [left, bottom, right, top] = page.view;
  const lines: PdfLine[] = [];
  let line: PdfLine | undefined;
  for (const item of items) {
    if (!('str' in item)) continue;
    const [, , , , x, y] = item.transform;
    const size = Math.max(1, item.height);
    if (item.str.trim()) {
      if (!line || Math.abs(line.y - y) > size * 0.55 || x < line.x - size) {
        line = {
          runs: [],
          x,
          y,
          right: x,
          size,
          page: page.pageNumber,
          width: right - left,
          position: (y - bottom) / (top - bottom),
        };
        lines.push(line);
      } else if (x - line.right > size * 0.15) {
        addRun(line.runs, ' ', false);
      }
      addRun(line.runs, item.str.replace(/\s+/g, ' '), boldFonts.has(item.fontName));
      line.right = x + item.width;
    } else if (line && item.str) {
      addRun(line.runs, ' ', false);
    }
    if (item.hasEOL) line = undefined;
  }

  if (ops && operators && boldFonts.size) restoreFallbackBold(lines, operators, ops, boldFonts);
  return filterPageFurniture(lines);
}

export function needsOcr(rows: PdfLine[]) {
  const text = rows.map(plain).join('').replace(/\s/g, '');
  if (!text) return true;
  const unreadable = text.match(/[\p{Cc}\p{Co}\uFFFD]/gu)?.length ?? 0;
  return unreadable / text.length >= 0.05 || unreadable >= 12;
}

export function filterPageFurniture(lines: PdfLine[]) {
  return lines.filter((row) => {
    const edge = Math.min(row.position, 1 - row.position);
    // ㎜, ㎡, 전각 문자와 PDF 추출 과정에서 끼어든 공백을 비교할 때만 정규화한다.
    const compact = plain(row).normalize('NFKC').replace(/\s+/g, '');
    const paper = /^(?:[AB]\d)?\d{2,4}(?:mm)?[x×*]\d{2,4}mm(?:\(([^()]*)\))?$/i.exec(compact);
    if (paper && (edge <= 0.12 || /백상지|중질지|재생지|용지|g\/m2/i.test(paper[1] ?? '')))
      return false;
    return (
      edge > 0.1 ||
      !/^[-–—]?\s*(?:page\s*)?\d{1,4}(?:\s*\/\s*\d{1,4})?\s*(?:쪽|페이지|[-–—])?$/i.test(plain(row))
    );
  });
}

// 표지나 짧은 제목이 많은 페이지에서도 본문 글자 크기를 기준으로 삼는다.
function bodySize(lines: PdfLine[]) {
  const counts = new Map<number, number>();
  for (const line of lines) {
    const size = Math.round(line.size * 2) / 2;
    counts.set(size, (counts.get(size) ?? 0) + plain(line).length);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
}

function joinSpace(before: string, after: string) {
  if (/[\s(「『]$/.test(before) || /^[,.;:!?%)」』]/.test(after)) return '';
  if (/[가-힣]에$/.test(before) && /^게(?:\s|$)/.test(after)) return '';
  const left = before.match(/[가-힣]+$/)?.[0];
  const right = after.match(/^[가-힣]+/)?.[0];
  if (!left || !right) return ' ';
  if (/(?:하여|되어|어|아)$/.test(left) && right === '야') return '';
  if (left.endsWith('로') && right === '운') return '';
  if (left.endsWith('장') && right === '단') return '';
  if (/[가-힣]$/.test(left) && /^다[.!?]/.test(after)) return '';
  // 조사·어미가 다음 줄로 넘어갔거나 한 음절만 앞줄 끝에 남은 경우.
  if (
    /^(은|는|을|를|이|가|에|의|로|으로|에서|에게|와|과|지|며|어|고자|하고자|하여|하며|한다|한다면|됨에|되었음|됩니다|입니다|적으로)$/.test(
      right
    )
  )
    return '';
  if (left.length === 1 && !/^[수등및후전중내각더두세것본그은는을를의와과이]$/.test(left))
    return '';
  return ' ';
}

function formatRuns(runs: Run[], heading: boolean) {
  return runs
    .map(({ text, bold }) => {
      const clean = escapeMarkdown(text.replace(/\s+/g, ' '));
      if (!bold || heading || !clean.trim()) return clean;
      return (
        (clean.startsWith(' ') ? ' ' : '') +
        '**' +
        clean.trim() +
        '**' +
        (clean.endsWith(' ') ? ' ' : '')
      );
    })
    .join('')
    .trim();
}

const marker = /^(?:[○●•◦▪◾□■]|[-+]\s|\d{1,3}[.)]\s|[가-힣]\.\s)/;
// PDF.js may separate the number, unit and parentheses into different font runs.
const articleTitle = /^제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*[（(]\s*(.+?)\s*[)）]$/;
const divisionTitle = /^제\s*(\d+)\s*([장절])\s*(.+)$/;
const numberedItem = /^(\d{1,3}[.)])\s+/;
const section = /^\d{1,2}\.\s+[^.!?。]{2,30}$/u;

// 여러 쪽의 같은 여백 위치에서 반복되는 문구만 제외한다.
function withoutRunningHeaders(rows: PdfLine[]) {
  const pages = new Map<string, Set<number>>();
  const keys = rows.map((row) => {
    if (row.position > 0.08 && row.position < 0.92) return;
    const key = `${Math.round(row.position * 100)}:${plain(row)}`;
    const seen = pages.get(key) ?? new Set<number>();
    seen.add(row.page);
    pages.set(key, seen);
    return key;
  });
  return rows.filter((_, index) => {
    const key = keys[index];
    return !key || pages.get(key)?.size === 1;
  });
}

export function pdfMarkdown(rows: PdfLine[]) {
  const lines = withoutRunningHeaders(rows);
  const normal = bodySize(lines);
  const texts = lines.map(plain);
  const regulation = texts.some((text) => articleTitle.test(text));
  let inArticle = false;
  const listLevels: { x: number; width: number }[] = [];
  let indent = '';
  const sections = lines.filter(
    (_, i) =>
      section.test(texts[i]) &&
      !section.test(texts[i - 1] ?? '') &&
      !section.test(texts[i + 1] ?? '')
  );
  const numbered = new Set(sections.length >= 2 ? sections : []);
  const large = lines.some((line) => line.size >= normal * 1.3);
  const output: string[] = [];
  let runs: Run[] = [];
  let prefix = '';
  let markerText = '';
  let listStart: number | undefined;

  function flush() {
    if (!runs.length && !markerText) return;
    const text = markerText + formatRuns(runs, !!prefix);
    markerText = '';
    output.push(indent + prefix + text.replace(/^(#+|\+)(?=\s)/, '\\$1'));
    runs = [];
  }

  lines.forEach((line, i) => {
    const text = texts[i];
    const ratio = line.size / normal;
    const article = articleTitle.exec(text);
    const division = regulation && divisionTitle.exec(text);
    if (article || division) {
      flush();
      listLevels.length = 0;
      listStart = undefined;
      indent = '';
      inArticle = !!article;
      // Construct one heading, ignoring the per-glyph bold flags.
      if (article) {
        const [, number, suffix, name] = article;
        prefix = '#### ';
        output.push(
          prefix +
            '제' +
            number +
            '조' +
            (suffix ? '의' + suffix : '') +
            '(' +
            escapeMarkdown(name.replace(/\s+/g, ' ')) +
            ')'
        );
      } else if (division) {
        const [, number, unit, name] = division;
        prefix = unit === '장' ? '## ' : '### ';
        output.push(
          prefix + '제' + number + unit + ' ' + escapeMarkdown(name.trim().replace(/\s+/g, ' '))
        );
      }
      return;
    }
    const item = inArticle && numberedItem.exec(text);
    const heading = item
      ? ''
      : ratio >= 1.3 && text.length < 100
        ? '## '
        : (ratio >= 1.13 && text.length < 90) || numbered.has(line)
          ? large
            ? '### '
            : '## '
          : /^[□■]\s*\S/.test(text) && text.length < 60
            ? '#### '
            : '';
    const prev = lines[i - 1];
    const before = texts[i - 1] ?? '';
    const samePage = prev?.page === line.page;
    const hangingIndent = listStart !== undefined && line.x > listStart + normal;
    // 독립된 굵은 발언자 표기를 앞뒤 일반 발언에 이어 붙이지 않는다.
    const boldBoundary =
      prev && prev.runs.every((run) => run.bold) !== line.runs.every((run) => run.bold);
    const continuation =
      prev &&
      !prefix &&
      !boldBoundary &&
      !heading &&
      !marker.test(text) &&
      !/^(?:제\s*\d+\s*조|「.*」$)/.test(text) &&
      (hangingIndent || !/[.!?。！？][”’」)]?$/.test(before)) &&
      Math.abs(prev.size - line.size) < normal * 0.15 &&
      line.x >= prev.x - normal &&
      line.x <= prev.x + normal * 4 &&
      (samePage || before.length >= 8 || hangingIndent) &&
      (!samePage || (prev.y > line.y && prev.y - line.y < normal * 2.35)) &&
      (hangingIndent ||
        prev.right >= prev.width * 0.78 ||
        (!samePage && prev.right - prev.x > normal * 10));

    if (continuation) {
      const space = joinSpace(before, text);
      if (space) addRun(runs, space, false);
    } else {
      flush();
      indent = '';
      if (item) {
        // PDF의 가로 좌표를 상위 목록 번호 너비에 맞는 Markdown 들여쓰기로 변환한다.
        while (listLevels.length && line.x <= listLevels.at(-1)!.x + normal * 0.75) {
          listLevels.pop();
        }
        indent = ' '.repeat(listLevels.reduce((sum, level) => sum + level.width, 0));
        markerText = item[1] + ' ';
        listLevels.push({ x: line.x, width: markerText.length });
      } else {
        listLevels.length = 0;
      }
      prefix = heading;
      listStart = /^\d+[.)]\s/.test(text) && !heading ? line.x : undefined;
    }
    // Keep the list marker outside bold spans, even if it spans multiple runs.
    let skip = item ? item[0].length : 0;
    line.runs.forEach((run, index) => {
      let value = run.text;
      if (index === 0) value = value.trimStart();
      if (index === line.runs.length - 1) value = value.trimEnd();
      if (skip) {
        const consumed = Math.min(skip, value.length);
        value = value.slice(consumed);
        skip -= consumed;
      }
      if (value) addRun(runs, value, run.bold);
    });
  });
  flush();
  return output.join('\n\n');
}
