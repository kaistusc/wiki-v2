export type DebateStatus = 'open' | 'paused' | 'closed';

export const TOPIC_MAX = 100;
export const CONTENT_MAX = 5000;

export type ModAction =
  | { type: 'status'; status: DebateStatus }
  | { type: 'rename'; topic: string }
  | { type: 'move'; toPageId: number; toTitle: string }
  | { type: 'hide' | 'unhide'; seq: number };

export function cleanText(value: unknown, max: number): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= max ? text : null;
}

export function canComment(status: DebateStatus) {
  return status === 'open';
}

const statusMessage: Record<DebateStatus, string> = {
  open: '토론을 다시 열었습니다.',
  paused: '토론을 일시 중지했습니다.',
  closed: '토론을 종료했습니다.',
};

export function systemMessage(action: ModAction, from?: string): string {
  switch (action.type) {
    case 'status':
      return statusMessage[action.status];
    case 'rename':
      return `주제를 "${from}"에서 "${action.topic}"(으)로 변경했습니다.`;
    case 'move':
      return `토론을 "${from}" 문서에서 "${action.toTitle}" 문서로 옮겼습니다.`;
    case 'hide':
      return `#${action.seq} 댓글을 숨겼습니다.`;
    case 'unhide':
      return `#${action.seq} 댓글의 숨김을 해제했습니다.`;
  }
}

/** Splits `#N` comment references out of text; `page#3`, `&#35;` and unknown numbers stay text. */
export function splitRefs(text: string, maxSeq: number): (string | number)[] {
  const parts: (string | number)[] = [];
  let last = 0;
  for (const match of text.matchAll(/#(\d+)/g)) {
    const seq = Number(match[1]);
    const before = text[match.index - 1] ?? '';
    if (seq < 1 || seq > maxSeq || /[\p{L}\p{N}_&]/u.test(before)) continue;
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push(seq);
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Accepts a wiki path, optionally pasted as `/docs/...` or URL-encoded. */
export function normalizeWikiPath(value: unknown): string | null {
  const raw = cleanText(value, 1000)
    ?.replace(/^\/+/, '')
    .replace(/^docs\//, '');
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Notices for input mistakes; the action redirects with `error=<code>` instead of crashing. */
export const DEBATE_ERRORS: Record<string, string> = {
  input: '내용을 확인해 주세요. 비어 있거나 너무 깁니다.',
  login: '로그인이 필요합니다. 다시 로그인한 뒤 시도해 주세요.',
  move: '옮길 문서를 찾을 수 없습니다. 문서 경로를 확인해 주세요.',
  'move-denied': '옮길 문서에 대한 관리 권한이 없습니다.',
};

export function debateHref(path: string, threadId?: number, seq?: number, error?: string) {
  const docPath = path.split('/').map(encodeURIComponent).join('/');
  return (
    `/docs/${docPath}?mode=debate` +
    (threadId ? `&thread=${threadId}` : '') +
    (error ? `&error=${error}` : '') +
    (threadId && seq ? `#c${seq}` : '')
  );
}
