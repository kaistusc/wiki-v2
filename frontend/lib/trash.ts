export function trashEntry(path: string) {
  const match = /^__trash__\/(.+)__(deleted__\d{8}-\d{6}|merged__\d+-\d+)$/.exec(path);
  if (!match || match[1].split('/').some((p) => !p || p === '.' || p === '..' || p === '__trash__'))
    return null;
  return { original: match[1], merged: match[2].startsWith('merged') };
}
