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

async function requireUser() {
  const id = await currentUserId();
  if (!id) throw new Error('로그인이 필요합니다.');
  return Number(id);
}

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

async function moderatorContext(form: FormData) {
  const user = await requireUser();
  const context = await threadContext(form);
  if (!(await pageAccess(context.page.path)).canMove) throw new Error('권한이 없습니다.');
  return { ...context, user };
}

export async function startThread(form: FormData) {
  const user = await requireUser();
  const page = await livePage(positiveInt(form.get('pageId')));
  const topic = cleanText(form.get('topic'), TOPIC_MAX);
  const content = cleanText(form.get('content'), CONTENT_MAX);
  if (!page || !topic || !content) throw invalid();
  const threadId = await createThread(page.id, user, topic, content);
  redirect(debateHref(page.path, threadId));
}

export async function postComment(form: FormData) {
  const user = await requireUser();
  const { threadId, page } = await threadContext(form);
  const content = cleanText(form.get('content'), CONTENT_MAX);
  if (!content) throw invalid();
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
  if (!topic) throw invalid();
  await moderate(threadId, user, { type: 'rename', topic });
  redirect(debateHref(page.path, threadId));
}

export async function moveThread(form: FormData) {
  const { threadId, page, user } = await moderatorContext(form);
  const targetPath = normalizeWikiPath(form.get('targetPath'));
  const target = targetPath ? await livePageByPath(targetPath) : null;
  if (!target || target.id === page.id) throw invalid();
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
