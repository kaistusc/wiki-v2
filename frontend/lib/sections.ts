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

function decoded(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function anchorKey(text: string) {
  return text
    .normalize('NFC')
    .replace(/¶/g, '')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .replace(/^kai-/, '');
}

// Heading ids differ by renderer, so old anchors (#제목, #.EC.A0.9C) are matched on arrival.
export function sectionAnchor(hash: string, headings: { id: string; text: string }[]) {
  const name = decoded(hash);
  for (const text of [name, decoded(name.replace(/\.([0-9A-F]{2})/g, '%$1'))]) {
    const key = anchorKey(text);
    if (!key) continue;
    const match =
      headings.find((h) => h.id === text) ??
      headings.find((h) => anchorKey(h.id) === key) ??
      headings.find((h) => anchorKey(h.text) === key);
    if (match) return match.id;
    const [, title, count] = /^(.+) (\d+)$/.exec(key) ?? [];
    const repeated = title && headings.filter((h) => anchorKey(h.text) === title);
    if (repeated && repeated[Number(count) - 1]) return repeated[Number(count) - 1].id;
  }
}
