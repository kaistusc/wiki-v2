export function sections(markdown: string) {
  const lines = markdown.split('\n');
  const headings: { start: number; end: number; level: number; title: string }[] = [];
  let fence = '';
  for (const [index, line] of lines.entries()) {
    if (fence) {
      if (
        line.trim().startsWith(fence) &&
        !line.trim().replace(new RegExp('^' + fence[0] + '+'), '').length
      )
        fence = '';
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (marker) {
      fence = marker[1];
      continue;
    }
    const match = /^ {0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const level = match[1].length;
    for (let i = headings.length - 1; i >= 0; i--) {
      if (headings[i].level < level) break;
      if (headings[i].end === lines.length) headings[i].end = index;
    }
    headings.push({
      start: index,
      end: lines.length,
      level,
      title: match[2].replace(/\s+#+$/, ''),
    });
  }
  return headings;
}
export function replaceSection(
  original: string,
  section: ReturnType<typeof sections>[number],
  body: string
) {
  const lines = original.split('\n');
  const tail = lines.slice(section.end);
  return [
    ...lines.slice(0, section.start),
    body.trimEnd(),
    ...(tail.length ? ['', ...tail] : []),
  ].join('\n');
}
