'use server';

import { redirect } from 'next/navigation';

import {
  addComment,
  createThread,
  livePage,
  livePageByPath,
  moderate,
  threadPageId,
} from './debate';
import {
  CONTENT_MAX,
  TOPIC_MAX,
  cleanText,
  debateHref,
  normalizeWikiPath,
  type DebateStatus,
} from './debateRules';
import { currentUserId, pageAccess } from './pageAccess';

const invalid = () => new Error('입력이 올바르지 않습니다.');
const STATUSES: DebateStatus[] = ['open', 'paused', 'closed'];

type Page = { path: string };

/** Expected mistakes (empty input, expired session, bad target) show a notice, not a crash page. */
function fail(page: Page, threadId: number | undefined, code: string): never {
  redirect(debateHref(page.path, threadId, undefined, code));
}

async function requireUser(page: Page, threadId?: number) {
  const id = await currentUserId();
  if (!id) fail(page, threadId, 'login');
  return Number(id);
}

// Malformed ids only come from tampered requests, so they still throw.
function positiveInt(value: FormDataEntryValue | null) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw invalid();
  return n;
}

/** Resolves the thread's page from the DB; the form never decides which page is checked. */
async function threadContext(form: FormData) {
  const threadId = positiveInt(form.get('threadId'));
  const pageId = await threadPageId(threadId);
  const page = pageId === null ? null : await livePage(pageId);
  if (!page) throw invalid();
  return { threadId, page };
}

async function canModerate(path: string) {
  return (await pageAccess(path)).canMove;
}

async function moderatorContext(form: FormData) {
  const context = await threadContext(form);
  const user = await requireUser(context.page, context.threadId);
  if (!(await canModerate(context.page.path))) throw new Error('권한이 없습니다.');
  return { ...context, user };
}

export async function startThread(form: FormData) {
  const page = await livePage(positiveInt(form.get('pageId')));
  if (!page) throw invalid();
  const user = await requireUser(page);
  const topic = cleanText(form.get('topic'), TOPIC_MAX);
  const content = cleanText(form.get('content'), CONTENT_MAX);
  if (!topic || !content) fail(page, undefined, 'input');
  const threadId = await createThread(page.id, user, topic, content);
  redirect(debateHref(page.path, threadId));
}

export async function postComment(form: FormData) {
  const { threadId, page } = await threadContext(form);
  const user = await requireUser(page, threadId);
  const content = cleanText(form.get('content'), CONTENT_MAX);
  if (!content) fail(page, threadId, 'input');
  // null means the thread was paused or closed meanwhile; the thread page then says so.
  const seq = await addComment(threadId, user, content);
  redirect(debateHref(page.path, threadId, seq ?? undefined));
}

export async function setStatus(form: FormData) {
  const { threadId, page, user } = await moderatorContext(form);
  const status = form.get('status') as DebateStatus;
  if (!STATUSES.includes(status)) throw invalid();
  await moderate(threadId, user, { type: 'status', status });
  redirect(debateHref(page.path, threadId));
}

export async function renameThread(form: FormData) {
  const { threadId, page, user } = await moderatorContext(form);
  const topic = cleanText(form.get('topic'), TOPIC_MAX);
  if (!topic) fail(page, threadId, 'input');
  await moderate(threadId, user, { type: 'rename', topic });
  redirect(debateHref(page.path, threadId));
}

export async function moveThread(form: FormData) {
  const { threadId, page, user } = await moderatorContext(form);
  const targetPath = normalizeWikiPath(form.get('targetPath'));
  const target = targetPath ? await livePageByPath(targetPath) : null;
  if (!target || target.id === page.id) fail(page, threadId, 'move');
  // Management needs rights on both documents, not only the source.
  if (!(await canModerate(target.path))) fail(page, threadId, 'move-denied');
  await moderate(threadId, user, { type: 'move', toPageId: target.id, toTitle: target.title });
  redirect(debateHref(target.path, threadId));
}

export async function setHidden(form: FormData) {
  const { threadId, page, user } = await moderatorContext(form);
  const seq = positiveInt(form.get('seq'));
  const hidden = form.get('hidden');
  if (hidden !== '1' && hidden !== '0') throw invalid();
  await moderate(threadId, user, { type: hidden === '1' ? 'hide' : 'unhide', seq });
  redirect(debateHref(page.path, threadId, seq));
}
