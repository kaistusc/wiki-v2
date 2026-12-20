export type TemplatePage = { title: string; path: string };

export function templateTitle(name: string) {
  return (
    '틀:' +
    name
      .trim()
      .replace(/^(?:틀|Template):/i, '')
      .replace(/_/g, ' ')
      .trim()
  );
}

export function templateCalls(text: string) {
  // Skip Markdown examples and triple-brace parameter declarations.
  const syntax =
    /```[\s\S]*?```|`[^`\n]*`|\{\{\{[^{}]*\}\}\}|\{\{([^{}]+)\}\}|\(\*\s*(틀:[^)]+)\)/g;
  return Array.from(text.matchAll(syntax)).flatMap(([raw, modern, legacy]) => {
    if (!modern && !legacy) return [];
    const [name, ...fields] = (modern || legacy).split(/\|(?![^\[\]\n]*\]\])/) as string[];
    const title = templateTitle(name);
    if (title === '틀:' || /[<>\n]/.test(title)) return [];
    let index = 1;
    const args = new Map<string, string>();
    for (const field of fields) {
      const split = field.indexOf('=');
      if (split < 0) args.set(String(index++), field.trim());
      else args.set(field.slice(0, split).trim(), field.slice(split + 1).trim());
    }
    return [{ raw, title, args, legacy: !!legacy }];
  });
}

export function parameters(text: string) {
  const fields = new Map<string, string | undefined>();
  for (const [, name, fallback] of text.matchAll(/\{\{\{([^{}|]+)(?:\|([^{}]*))?\}\}\}/g)) {
    fields.set(name.trim(), fallback);
  }
  return fields;
}
