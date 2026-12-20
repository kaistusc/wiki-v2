// 줄 첫머리의 연도와 날짜 자리표시자(예: 2026. XX / XX)를 목록과 구별한다.
const dateLine = /^((?:19|20)\d{2})\.\s+(?=(?:\d{1,2}|[xX]{1,2})\s*(?:[./-]|월|$))/;

export function escapeDateLine(text: string) {
  return text.replace(dateLine, '$1\\. ');
}

// 직접 입력하거나 이전에 저장한 날짜는 Markdown 파서가 이미 ol로 변환한 상태다.
export function restoreDateLines(root: HTMLElement) {
  for (const list of root.querySelectorAll<HTMLOListElement>('ol[start]:not(.wiki-date-line)')) {
    const item = list.firstElementChild;
    if (!item || list.childElementCount !== 1 || item.tagName !== 'LI') continue;
    if (!/^(19|20)\d{2}$/.test(String(list.start))) continue;

    // "2026. 12. 13."은 연·월·일이 각각 중첩된 ol로 렌더링되기도 한다.
    let current = item;
    let prefix = `${list.start}. `;
    for (const limit of [12, 31]) {
      const nested = current.firstElementChild;
      if (
        !(nested instanceof HTMLOListElement) ||
        current.childElementCount !== 1 ||
        nested.childElementCount !== 1 ||
        nested.start < 1 ||
        nested.start > limit
      )
        break;
      prefix += `${nested.start}. `;
      current = nested.children[0];
    }
    if (!dateLine.test(prefix + current.textContent.trim())) continue;
    const paragraph = current.querySelector(':scope > p:first-child') ?? current;
    paragraph.prepend(prefix);
    if (current !== item) item.replaceChildren(...current.childNodes);
    list.classList.add('wiki-date-line');
  }
}
