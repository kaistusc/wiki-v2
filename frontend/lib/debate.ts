import type { PoolClient } from 'pg';

import { pool } from './db';
import { type DebateStatus, type ModAction, systemMessage } from './debateRules';

export type DebateThread = {
  id: number;
  pageId: number;
  topic: string;
  status: DebateStatus;
  commentCount: number;
  authorId: number | null;
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DebateComment = {
  id: number;
  seq: number | null;
  kind: 'user' | 'system';
  content: string;
  hidden: boolean;
  authorId: number | null;
  authorName: string | null;
  createdAt: Date;
};

type Page = { id: number; path: string; title: string };

let ready: Promise<void> | undefined;
function ensureTables() {
  return (ready ??= pool
    .query(
      `
    CREATE TABLE IF NOT EXISTS wiki_debate_thread (
      id bigserial PRIMARY KEY, page_id integer NOT NULL, topic text NOT NULL,
      status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paused','closed')),
      comment_count integer NOT NULL DEFAULT 0, author_id integer,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS wiki_debate_thread_page ON wiki_debate_thread(page_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS wiki_debate_comment (
      id bigserial PRIMARY KEY,
      thread_id bigint NOT NULL REFERENCES wiki_debate_thread(id) ON DELETE CASCADE,
      seq integer, kind text NOT NULL DEFAULT 'user' CHECK (kind IN ('user','system')),
      author_id integer, content text NOT NULL, hidden boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (thread_id, seq)
    )
  `
    )
    .then(() => {})
    .catch((error: unknown) => {
      ready = undefined;
      throw error;
    }));
}

async function tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensureTables();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

const livePageSql = `SELECT id, path, title FROM pages
  WHERE "localeCode" = 'en' AND path NOT LIKE '\\_\\_trash\\_\\_/%'`;

export async function livePage(pageId: number): Promise<Page | null> {
  const { rows } = await pool.query(`${livePageSql} AND id = $1`, [pageId]);
  return rows[0] ?? null;
}

export async function livePageByPath(path: string): Promise<Page | null> {
  const { rows } = await pool.query(`${livePageSql} AND path = $1`, [path]);
  return rows[0] ?? null;
}

export async function threadPageId(threadId: number): Promise<number | null> {
  await ensureTables();
  const { rows } = await pool.query('SELECT page_id FROM wiki_debate_thread WHERE id = $1', [
    threadId,
  ]);
  return rows[0]?.page_id ?? null;
}

const threadSql = `SELECT t.*, u.name AS author_name FROM wiki_debate_thread t
  LEFT JOIN users u ON u.id = t.author_id`;

function toThread(row: Record<string, unknown>): DebateThread {
  return {
    id: Number(row.id),
    pageId: row.page_id as number,
    topic: row.topic as string,
    status: row.status as DebateStatus,
    commentCount: row.comment_count as number,
    authorId: row.author_id as number | null,
    authorName: (row.author_name as string | null) ?? null,
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
  };
}

export async function listThreads(pageId: number): Promise<DebateThread[]> {
  await ensureTables();
  const { rows } = await pool.query(
    `${threadSql} WHERE t.page_id = $1 ORDER BY t.updated_at DESC, t.id DESC`,
    [pageId]
  );
  return rows.map(toThread);
}

/** Hidden comment bodies stay in the DB unless `includeHidden` (moderators). */
export async function getThread(
  pageId: number,
  threadId: number,
  includeHidden = false
): Promise<{ thread: DebateThread; comments: DebateComment[] } | null> {
  await ensureTables();
  const { rows } = await pool.query(`${threadSql} WHERE t.id = $1 AND t.page_id = $2`, [
    threadId,
    pageId,
  ]);
  if (!rows[0]) return null;
  const comments = await pool.query(
    `SELECT c.id, c.seq, c.kind, c.hidden, c.author_id, c.created_at, u.name AS author_name,
      CASE WHEN c.hidden AND NOT $2 THEN '' ELSE c.content END AS content
    FROM wiki_debate_comment c
    LEFT JOIN users u ON u.id = c.author_id
    WHERE c.thread_id = $1 ORDER BY c.created_at, c.id`,
    [threadId, includeHidden]
  );
  return {
    thread: toThread(rows[0]),
    comments: comments.rows.map((row: Record<string, unknown>) => ({
      id: Number(row.id),
      seq: (row.seq as number | null) ?? null,
      kind: row.kind as 'user' | 'system',
      content: row.content as string,
      hidden: row.hidden as boolean,
      authorId: row.author_id as number | null,
      authorName: (row.author_name as string | null) ?? null,
      createdAt: row.created_at as Date,
    })),
  };
}

export function createThread(pageId: number, userId: number, topic: string, content: string) {
  return tx(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO wiki_debate_thread (page_id, topic, author_id, comment_count)
      VALUES ($1, $2, $3, 1) RETURNING id`,
      [pageId, topic, userId]
    );
    const id = Number(rows[0].id);
    await client.query(
      'INSERT INTO wiki_debate_comment (thread_id, seq, author_id, content) VALUES ($1, 1, $2, $3)',
      [id, userId, content]
    );
    return id;
  });
}

/** Returns the new comment's number, or null when the thread is missing or not open. */
export function addComment(threadId: number, userId: number, content: string) {
  return tx(async (client): Promise<number | null> => {
    // Locks the thread row, so concurrent comments get consecutive numbers.
    const { rows } = await client.query(
      `UPDATE wiki_debate_thread SET comment_count = comment_count + 1, updated_at = now()
      WHERE id = $1 AND status = 'open' RETURNING comment_count`,
      [threadId]
    );
    if (!rows[0]) return null;
    const seq: number = rows[0].comment_count;
    await client.query(
      'INSERT INTO wiki_debate_comment (thread_id, seq, author_id, content) VALUES ($1, $2, $3, $4)',
      [threadId, seq, userId, content]
    );
    return seq;
  });
}

/** Applies a moderator action and logs it in the thread; false when nothing changed. */
export function moderate(threadId: number, userId: number, action: ModAction) {
  return tx(async (client): Promise<boolean> => {
    const { rows } = await client.query(
      'SELECT topic, status, page_id FROM wiki_debate_thread WHERE id = $1 FOR UPDATE',
      [threadId]
    );
    const thread = rows[0];
    if (!thread) return false;

    let from: string | undefined;
    let changed: number | null = 0;
    if (action.type === 'status' && thread.status !== action.status) {
      ({ rowCount: changed } = await client.query(
        'UPDATE wiki_debate_thread SET status = $2, updated_at = now() WHERE id = $1',
        [threadId, action.status]
      ));
    } else if (action.type === 'rename' && thread.topic !== action.topic) {
      from = thread.topic;
      ({ rowCount: changed } = await client.query(
        'UPDATE wiki_debate_thread SET topic = $2, updated_at = now() WHERE id = $1',
        [threadId, action.topic]
      ));
    } else if (action.type === 'move' && thread.page_id !== action.toPageId) {
      const old = await client.query('SELECT title FROM pages WHERE id = $1', [thread.page_id]);
      from = old.rows[0]?.title ?? '알 수 없는 문서';
      ({ rowCount: changed } = await client.query(
        'UPDATE wiki_debate_thread SET page_id = $2, updated_at = now() WHERE id = $1',
        [threadId, action.toPageId]
      ));
    } else if (action.type === 'hide' || action.type === 'unhide') {
      const hidden = action.type === 'hide';
      ({ rowCount: changed } = await client.query(
        `UPDATE wiki_debate_comment SET hidden = $3
        WHERE thread_id = $1 AND seq = $2 AND kind = 'user' AND hidden <> $3`,
        [threadId, action.seq, hidden]
      ));
    }
    if (!changed) return false;

    await client.query(
      `INSERT INTO wiki_debate_comment (thread_id, kind, author_id, content)
      VALUES ($1, 'system', $2, $3)`,
      [threadId, userId, systemMessage(action, from)]
    );
    return true;
  });
}

export async function userThreads(userId: number, pageIds: number[], offset: number) {
  await ensureTables();
  const { rows } = await pool.query<{
    id: number;
    page_id: number;
    topic: string;
    status: DebateStatus;
    seq: number;
    stamp: Date;
    comments: number;
  }>(
    `
    SELECT t.id::int, t.page_id, t.topic, t.status, max(c.seq) AS seq,
           max(c.created_at) AS stamp, count(*)::int AS comments
    FROM wiki_debate_thread t JOIN wiki_debate_comment c ON c.thread_id=t.id
    WHERE c.author_id=$1 AND c.kind='user' AND NOT c.hidden AND t.page_id=ANY($2::int[])
    GROUP BY t.id ORDER BY stamp DESC, t.id DESC LIMIT 11 OFFSET $3
  `,
    [userId, pageIds, offset]
  );
  return rows;
}
