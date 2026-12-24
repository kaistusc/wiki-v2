import { organization } from './organization';

export type EditSnapshot = {
  id: number;
  path: string;
  title: string;
  updatedAt: string;
  content: string;
  authorId?: number;
  authorName?: string;
  tags?: { tag: string }[];
};
export function changedPage(current: EditSnapshot, expected: string | undefined) {
  if (!current.updatedAt) return { error: '최신 버전을 확인할 수 없습니다. 다시 시도해 주세요.' };
  if (expected === current.updatedAt) return;
  const { id, path, title, updatedAt, content, authorId, authorName, tags } = current;
  return {
    stale: {
      id,
      path,
      title,
      updatedAt,
      content,
      authorId,
      authorName,
      organization: organization(tags?.map((t) => t.tag)),
    },
  };
}
export type ChangedPage = Extract<ReturnType<typeof changedPage>, { stale: unknown }>['stale'];
