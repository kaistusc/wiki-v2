export function headingNumbers(levels: number[]) {
  const level = [0];
  const count = [0];
  let depth = 0;
  let previous = 0;
  return levels.map((current) => {
    if (current > previous) {
      depth++;
      count[depth] = 0;
      level[depth] = current;
    } else if (current < previous) {
      let i = depth;
      while (i > 0 && level[i] > current) i--;
      depth = level[i] === current ? i : i + 1;
      level[depth] = current;
    }
    count[depth]++;
    previous = current;
    return count.slice(1, depth + 1).join('.');
  });
}
