import UserLink from '@/components/UserLink';
import Link from '@/components/WikiLink';
import { type DebateComment, type DebateThread, getThread, listThreads } from '@/lib/debate';
import {
  moveThread,
  postComment,
  renameThread,
  setHidden,
  setStatus,
  startThread,
} from '@/lib/debateActions';
import {
  CONTENT_MAX,
  DEBATE_ERRORS,
  TOPIC_MAX,
  canComment,
  debateHref,
  splitRefs,
  type DebateStatus,
} from '@/lib/debateRules';
import { currentUserId, pageAccess } from '@/lib/pageAccess';

const STATUS_LABEL: Record<DebateStatus, string> = {
  open: '진행 중',
  paused: '일시 중지',
  closed: '종료',
};
const STATUS_ACTION: Record<DebateStatus, string> = {
  open: '다시 열기',
  paused: '일시 중지',
  closed: '종료',
};
const STATUSES: DebateStatus[] = ['open', 'paused', 'closed'];

const linkClass = 'text-[#0745AD] hover:underline';
const buttonClass =
  'border border-[#a2a9b1] bg-[#f8f9fa] px-3 py-1 text-sm text-[#202122] hover:bg-white';
const inputClass =
  'block w-full border border-[#a2a9b1] p-2 text-sm text-[#202122] focus:outline-[#36c]';

function formatDate(date: Date) {
  return date.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
}

type Props = { pageId: number; path: string; title: string; threadId?: string; error?: string };

export default async function DebateView({ pageId, path, title, threadId, error }: Props) {
  const userId = await currentUserId();
  const isMod = userId
    ? await pageAccess(path)
        .then((access) => access.canMove)
        .catch(() => false)
    : false;

  return (
    <section>
      <h1 className="border-b border-gray-200 pb-3 text-3xl font-bold tracking-tight text-gray-900 break-words">
        {title} <span className="text-xl font-normal text-gray-600">토론</span>
      </h1>
      {error && DEBATE_ERRORS[error] && (
        <p
          role="alert"
          className="my-3 border-l-4 border-red-400 bg-red-50 px-3 py-2 text-gray-800"
        >
          {DEBATE_ERRORS[error]}
        </p>
      )}
      {threadId === undefined ? (
        <ThreadList pageId={pageId} path={path} loggedIn={!!userId} />
      ) : (
        <ThreadView
          pageId={pageId}
          path={path}
          threadId={Number(threadId)}
          loggedIn={!!userId}
          isMod={isMod}
        />
      )}
    </section>
  );
}

async function ThreadList({
  pageId,
  path,
  loggedIn,
}: {
  pageId: number;
  path: string;
  loggedIn: boolean;
}) {
  const threads = await listThreads(pageId);

  return (
    <>
      {threads.length ? (
        <ul className="my-4 divide-y divide-gray-200 border border-[#c8ccd1]">
          {threads.map((thread) => (
            <li key={thread.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
              <Link href={debateHref(path, thread.id)} className={`${linkClass} font-semibold`}>
                {thread.topic}
              </Link>
              <span className="text-sm text-gray-600">
                <UserLink id={thread.authorId} name={thread.authorName} /> ·{' '}
                {STATUS_LABEL[thread.status]} · 댓글 {thread.commentCount} ·{' '}
                {formatDate(thread.updatedAt)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-4 text-gray-700">아직 토론이 없습니다.</p>
      )}

      {loggedIn ? (
        <form action={startThread} className="space-y-2 border border-[#c8ccd1] p-3">
          <h2 className="font-bold">새 토론 열기</h2>
          <input type="hidden" name="pageId" value={pageId} />
          <label className="block text-sm">
            주제
            <input name="topic" required maxLength={TOPIC_MAX} className={inputClass} />
          </label>
          <label className="block text-sm">
            첫 댓글
            <textarea
              name="content"
              required
              maxLength={CONTENT_MAX}
              rows={5}
              className={inputClass}
            />
          </label>
          <button type="submit" className={buttonClass}>
            토론 열기
          </button>
        </form>
      ) : (
        <p className="text-gray-700">로그인 후 토론에 참여할 수 있습니다.</p>
      )}
    </>
  );
}

async function ThreadView({
  pageId,
  path,
  threadId,
  loggedIn,
  isMod,
}: {
  pageId: number;
  path: string;
  threadId: number;
  loggedIn: boolean;
  isMod: boolean;
}) {
  const backLink = (
    <Link href={debateHref(path)} className={linkClass}>
      토론 목록으로
    </Link>
  );
  const data =
    Number.isInteger(threadId) && threadId > 0 ? await getThread(pageId, threadId, isMod) : null;
  if (!data) {
    return <p className="my-4">토론을 찾을 수 없습니다. {backLink}</p>;
  }
  const { thread, comments } = data;

  return (
    <>
      <div className="my-3 flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-xl font-bold break-words">{thread.topic}</h2>
        <span className="text-sm text-gray-600">{STATUS_LABEL[thread.status]}</span>
        <span className="ml-auto text-sm">{backLink}</span>
      </div>

      {isMod && <ModeratorTools thread={thread} />}

      <div className="my-4">
        {comments.map((comment) =>
          comment.kind === 'system' ? (
            <p key={comment.id} className="mb-3 px-3 text-sm text-gray-500">
              관리자 <UserLink id={comment.authorId} name={comment.authorName} />: {comment.content}{' '}
              ({formatDate(comment.createdAt)})
            </p>
          ) : (
            <Comment
              key={comment.id}
              comment={comment}
              threadId={thread.id}
              maxSeq={thread.commentCount}
              isMod={isMod}
            />
          )
        )}
      </div>

      {!canComment(thread.status) ? (
        <p className="border-l-4 border-amber-400 bg-amber-50 px-3 py-2 text-gray-800">
          {thread.status === 'paused'
            ? '일시 중지된 토론입니다. 지금은 댓글을 달 수 없습니다.'
            : '종료된 토론입니다.'}
        </p>
      ) : loggedIn ? (
        <form action={postComment} className="space-y-2">
          <input type="hidden" name="threadId" value={thread.id} />
          <textarea
            name="content"
            required
            maxLength={CONTENT_MAX}
            rows={5}
            aria-label="댓글"
            className={inputClass}
          />
          <button type="submit" className={buttonClass}>
            댓글 달기
          </button>
        </form>
      ) : (
        <p className="text-gray-700">로그인 후 토론에 참여할 수 있습니다.</p>
      )}
    </>
  );
}

function Comment({
  comment,
  threadId,
  maxSeq,
  isMod,
}: {
  comment: DebateComment;
  threadId: number;
  maxSeq: number;
  isMod: boolean;
}) {
  return (
    <article id={`c${comment.seq}`} className="mb-3 border border-[#c8ccd1]">
      <header className="flex flex-wrap items-center gap-x-2 bg-[#eaf3ff] px-3 py-1 text-sm">
        <a href={`#c${comment.seq}`} className="font-bold text-[#0745AD]">
          #{comment.seq}
        </a>
        <span className="font-semibold">
          <UserLink id={comment.authorId} name={comment.authorName} />
        </span>
        <span className="text-gray-500">{formatDate(comment.createdAt)}</span>
        {isMod && (
          <form action={setHidden} className="ml-auto">
            <input type="hidden" name="threadId" value={threadId} />
            <input type="hidden" name="seq" value={comment.seq ?? ''} />
            <input type="hidden" name="hidden" value={comment.hidden ? '0' : '1'} />
            <button type="submit" className={linkClass}>
              {comment.hidden ? '숨김 해제' : '숨기기'}
            </button>
          </form>
        )}
      </header>
      <div className="px-3 py-2 whitespace-pre-wrap break-words">
        {comment.hidden && !isMod ? (
          <span className="text-gray-500 italic">관리자가 숨긴 댓글입니다.</span>
        ) : (
          <span className={comment.hidden ? 'text-gray-400' : undefined}>
            {comment.hidden && '[숨김] '}
            {splitRefs(comment.content, maxSeq).map((part, index) =>
              typeof part === 'number' ? (
                <a key={index} href={`#c${part}`} className={linkClass}>
                  #{part}
                </a>
              ) : (
                part
              )
            )}
          </span>
        )}
      </div>
    </article>
  );
}

function ModeratorTools({ thread }: { thread: DebateThread }) {
  const threadField = <input type="hidden" name="threadId" value={thread.id} />;

  return (
    <details className="my-3 border border-[#c8ccd1] px-3 py-2 text-sm">
      <summary className="cursor-pointer font-semibold">관리 도구</summary>
      <div className="mt-2 space-y-3">
        <div className="flex gap-2">
          {STATUSES.filter((status) => status !== thread.status).map((status) => (
            <form key={status} action={setStatus}>
              {threadField}
              <input type="hidden" name="status" value={status} />
              <button type="submit" className={buttonClass}>
                {STATUS_ACTION[status]}
              </button>
            </form>
          ))}
        </div>
        <form action={renameThread} className="flex gap-2">
          {threadField}
          <input
            name="topic"
            required
            maxLength={TOPIC_MAX}
            defaultValue={thread.topic}
            aria-label="새 주제"
            className={inputClass}
          />
          <button type="submit" className={`${buttonClass} shrink-0`}>
            주제 변경
          </button>
        </form>
        <form action={moveThread} className="flex gap-2">
          {threadField}
          <input
            name="targetPath"
            required
            placeholder="옮길 문서 경로 (예: 학생 단체/총학생회)"
            aria-label="옮길 문서 경로"
            className={inputClass}
          />
          <button type="submit" className={`${buttonClass} shrink-0`}>
            다른 문서로 이동
          </button>
        </form>
      </div>
    </details>
  );
}
