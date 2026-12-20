// Keep the print document independent of the wiki layout and its responsive styles.
const printStyles = `
  @page { size: A4; margin: 0; }
  html { background: white; }
  body {
    margin: 0;
    padding: 18mm 17mm;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
    font: 11pt/1.6 system-ui, sans-serif;
    color: #111;
    overflow-wrap: anywhere;
    print-color-adjust: exact;
    orphans: 3;
    widows: 3;
  }
  h1,h2,h3,h4,h5,h6 { line-height: 1.35; break-after: avoid; }
  body > h1 { margin: 0 0 1em; font-size: 21pt; border-bottom: 1px solid #aaa; padding-bottom: 8pt; }
  h2 { font-size: 16pt; }
  h3 { font-size: 13pt; }
  p { margin: .5em 0; }
  a { color: #0645ad; text-decoration: underline; }
  img,svg { max-width: 100%; max-height: 245mm; object-fit: contain; }
  tr,figure,img,blockquote,.footnotes li { break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; }
  th,td { border: 1px solid #aaa; padding: 4pt; }
  pre { white-space: pre-wrap; }
  .footnotes,.wiki-pdf-source { font-size: 9pt; }
  .toc-anchor,.wiki-footnote-preview,button { display: none; }
  ol.wiki-date-line { list-style: none; padding: 0; }
`;

export async function printDocument(title: string, content: Element, side?: Element | null) {
  const filename = title.replace(/[\\/:*?"<>|]/g, '_').trim() + '_카이스트 백과사전';
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0';
  document.body.append(frame);
  const originalTitle = document.title;
  function cleanup() {
    if (document.title === filename) document.title = originalTitle;
    frame.remove();
  }
  try {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) throw new Error('PDF 출력 창을 열 수 없습니다.');
    doc.documentElement.lang = 'ko';
    doc.title = filename;
    const style = doc.createElement('style');
    style.textContent = printStyles;
    doc.head.append(style);
    const heading = doc.createElement('h1');
    heading.textContent = title;
    const body = doc.importNode(content, true);
    if (side) body.prepend(...Array.from(side.children, (node) => doc.importNode(node, true)));
    body.querySelectorAll('script,iframe,object,embed').forEach((node) => node.remove());
    const images = Array.from(body.querySelectorAll('img'));
    images.forEach((image) => {
      image.loading = 'eager';
    });
    doc.body.append(heading, body);
    await Promise.allSettled([doc.fonts.ready, ...images.map((image) => image.decode())]);
    if (!content.isConnected) return cleanup();
    // Chromium uses the top-level title for the suggested PDF filename.
    document.title = filename;
    win.addEventListener('afterprint', cleanup, { once: true });
    win.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}
