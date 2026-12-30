'use server';

import { devMode } from './siteMode';
import { cookies } from 'next/headers';

import { mergeDocumentResults } from './documentLink';
import { activeProtection } from './policies';
import { trashEntry } from './trash';
import { withPageLocks } from './pageWrite';
import { changedPage } from './editConflict';
import { prepareCategoryHistory } from './categoryHistory';
import {
  membershipChanges,
  storedBody,
  visibleBody,
  organization,
  categoryIndex,
  categoryBranch,
  categoryName,
  parentPath,
  pageTags,
  pageCategory,
  validCategory,
  type Organization,
} from './organization';
import { findDocumentConflict } from './documentConflict';
import { pageAccess, isAdmin } from './pageAccess';
import { pool } from './db';
import { formatDeleteTimestamp } from './time';
import { childSlug, extractDescription, slugify } from './parseMarkdown';

const API = process.env.WIKI_API!;
const READ_TOKEN = process.env.WIKI_READ_TOKEN ?? '';

type GqlAuthMode = 'public' | 'optional' | 'required';

async function getWikiUserToken() {
  const cookieStore = await cookies();
  return cookieStore.get('wikijs_token')?.value ?? null;
}

async function gql(
  query: string,
  variables?: any,
  options: {
    auth?: GqlAuthMode;
  } = {}
) {
  const auth = options.auth ?? 'public';

  const userToken = await getWikiUserToken();

  let token: string | null = null;

  if (auth === 'required') {
    if (!userToken) {
      throw new Error('로그인이 필요합니다.');
    }

    token = userToken;
  }

  if (auth === 'optional') {
    token = userToken ?? READ_TOKEN ?? null;
  }

  if (auth === 'public') {
    token = devMode ? userToken || null : READ_TOKEN || null;
  }

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(API, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });

  return res.json();
}

function getUtf8ByteLength(value: string | null | undefined) {
  return new TextEncoder().encode(value ?? '').length;
}

export async function getWikiPage(path: string, locale = 'en') {
  let page;
  if (devMode) {
    const { rows } = await pool.query(
      `
    SELECT p.id,p.title,p.content,p.render,p."updatedAt" FROM pages p
    WHERE p.path=$1 AND p."localeCode"=$2 AND NOT p."isPrivate" AND p."isPublished"
    AND left(p.path,10)<>'__trash__/'`,
      [path, locale]
    );
    page = rows[0];
  } else {
    const data = await gql(
      `
    query ($path: String!, $locale: String!) {
      pages {
        singleByPath(path: $path, locale: $locale) {
          updatedAt
          id
          title
          content
          render
        }
      }
    }
    `,
      { path, locale },
      { auth: 'public' }
    );

    page = data.data.pages.singleByPath;
  }
  if (page && pageCategory(page.title)) {
    page.content = visibleBody(page.title, page.content);
    if (!page.content) page.render = '';
  }
  return page;
}

type WikiPage = {
  updatedAt?: string;
  tags?: string[];
  id: number;
  path: string;
  title: string;
};

export type WikiRevisionMetaInput = {
  organization?: Organization;
  editMessage?: string | null;
  isMinor?: boolean;

  /**
   * 신규 문서 생성처럼 byte diff 기준 content를 직접 지정하고 싶을 때 사용.
   * 예: 신규 문서는 placeholder 기준이 아니라 빈 문자열 기준으로 diff 계산.
   */
  previousContentForByteDiff?: string | null;
};

export async function fetchAllPages(): Promise<WikiPage[]> {
  if (devMode) return (await import('./preview-directory')).previewDirectory();
  const json = await gql(
    `
    query ($locale: String!) {
      pages {
        list(locale: $locale, orderBy: PATH) {
          updatedAt
          tags
          id
          path
          title
        }
      }
    }
    `,
    {
      locale: 'en',
    },
    { auth: 'public' }
  );

  if (json.errors) {
    console.error(json.errors);
    return [];
  }

  const pages = json.data.pages.list;
  const availablePages = pages.filter((page: WikiPage) => !page.path.startsWith('__trash__/'));

  return availablePages as WikiPage[];
}

// 역사 보기
export type WikiPageHistoryItem = {
  versionId: number;
  versionDate: string;
  authorId: number | null;
  authorName: string | null;
  actionType: string;
  valueBefore: string | null;
  valueAfter: string | null;

  editMessage?: string | null;
  isMinor?: boolean;

  byteSize?: number | null;
  byteDiff?: number | null;

  displayDate?: string;
  displayAuthorId?: number | null;
  displayAuthorName?: string | null;
};

async function getLatestWikiRevisionWithRetry(
  pageId: number,
  maxAttempts = 10,
  delayMs = 300
): Promise<WikiPageHistoryItem | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const history = await getRawWikiPageHistory(pageId, 0, 1);
    const latestRevision = history.trail[0];

    if (latestRevision) {
      return latestRevision;
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return null;
}

export async function fetchAllPagesForLogs() {
  const client = await pool.connect();

  try {
    const result = await client.query(`
      SELECT id, title, path
      FROM pages
      ORDER BY "updatedAt" DESC
    `);

    return result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      path: row.path,
    }));
  } finally {
    client.release();
  }
}

// 메타 정보를 포함하여 변경사항을 저장
export async function saveWikiRevisionMeta({
  pageId,
  versionId,
  authorId,
  authorName,
  editMessage,
  isMinor = false,
  byteSize,
  byteDiff,
}: {
  pageId: number;
  versionId: number;
  authorId: number | null;
  authorName?: string | null;
  editMessage?: string | null;
  isMinor?: boolean;
  byteSize?: number | null;
  byteDiff?: number | null;
}) {
  const client = await pool.connect();

  try {
    await client.query(
      `
      INSERT INTO wiki_revision_meta
        (
          page_id,
          version_id,
          author_id,
          author_name,
          edit_message,
          is_minor,
          byte_size,
          byte_diff
        )
      VALUES
        ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (page_id, version_id)
      DO UPDATE SET
        author_id = EXCLUDED.author_id,
        author_name = EXCLUDED.author_name,
        edit_message = EXCLUDED.edit_message,
        is_minor = EXCLUDED.is_minor,
        byte_size = EXCLUDED.byte_size,
        byte_diff = EXCLUDED.byte_diff,
        updated_at = NOW()
      `,
      [
        pageId,
        versionId,
        authorId,
        authorName?.trim() || null,
        editMessage?.trim() || null,
        isMinor,
        byteSize ?? null,
        byteDiff ?? null,
      ]
    );
  } finally {
    client.release();
  }
}

function summarizeHistory(history: { total: number; trail: WikiPageHistoryItem[] }) {
  return {
    total: history.total,
    trail: history.trail.map((item) => ({
      versionId: item.versionId,
      actionType: item.actionType,
      versionDate: item.versionDate,
      authorId: item.authorId,
      authorName: item.authorName,
      valueBefore: item.valueBefore,
      valueAfter: item.valueAfter,
    })),
  };
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForRevisionAfterUpdate({
  pageId,
  previousLatestVersionId,
  maxAttempts = 15,
  delayMs = 400,
}: {
  pageId: number;
  previousLatestVersionId: number | null;
  maxAttempts?: number;
  delayMs?: number;
}): Promise<WikiPageHistoryItem | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const history = await getRawWikiPageHistory(pageId, 0, 10);

    console.log('[waitForRevisionAfterUpdate] attempt:', {
      pageId,
      attempt,
      previousLatestVersionId,
      history: summarizeHistory(history),
    });

    const latest = history.trail[0];

    if (!latest) {
      await sleep(delayMs);
      continue;
    }

    if (previousLatestVersionId === null) {
      console.log('[waitForRevisionAfterUpdate] picked latest because previous is null:', latest);
      return latest;
    }

    if (latest.versionId !== previousLatestVersionId) {
      console.log('[waitForRevisionAfterUpdate] picked new latest:', latest);
      return latest;
    }

    // 기존 판에 새 편집의 메타데이터가 연결되지 않도록 최신 판이 바뀔 때까지 기다린다.
    await sleep(delayMs);
  }

  console.error('[waitForRevisionAfterUpdate] failed to find new revision:', {
    pageId,
    previousLatestVersionId,
    maxAttempts,
    delayMs,
  });

  return null;
}

export async function getWikiRevisionMetas(pageId: number): Promise<
  {
    pageId: number;
    versionId: number;
    authorId: number | null;
    authorName: string | null;
    editMessage: string | null;
    isMinor: boolean;
    byteSize: number | null;
    byteDiff: number | null;
    createdAt: string;
    updatedAt: string;
  }[]
> {
  const client = await pool.connect();

  try {
    const result = await client.query(
      `
      SELECT
        page_id,
        version_id,
        author_id,
        author_name,
        edit_message,
        is_minor,
        byte_size,
        byte_diff,
        created_at,
        updated_at
      FROM wiki_revision_meta
      WHERE page_id = $1
      ORDER BY created_at DESC
      `,
      [pageId]
    );

    return result.rows.map((row) => ({
      pageId: row.page_id,
      versionId: row.version_id,
      authorId: row.author_id,
      authorName: row.author_name,
      editMessage: row.edit_message,
      isMinor: row.is_minor,
      byteSize: row.byte_size,
      byteDiff: row.byte_diff,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  } finally {
    client.release();
  }
}

async function updateWikiPageWithPath(...args: Parameters<typeof persistPage>) {
  const [id, title, , path] = args;
  const current = (await getPageContentById(id)).data?.pages?.single;
  if (!current) throw new Error('문서를 찾을 수 없습니다.');
  if (
    current.title.startsWith('틀:') ||
    title.startsWith('틀:') ||
    current.path.startsWith('틀:') ||
    path.startsWith('틀:')
  ) {
    if (
      !(await pageAccess(current.path)).canEdit ||
      (current.path !== path && !(await pageAccess(path)).canEdit)
    )
      throw new Error('틀 편집 권한이 없습니다.');
    if (path.startsWith('__trash__/')) throw new Error('틀 삭제는 삭제 화면을 이용하세요.');
  }
  const meta = args[5];
  if (meta && meta.previousContentForByteDiff === undefined)
    args[5] = { ...meta, previousContentForByteDiff: current.content };
  args[6] = pageTags(
    current.tags.map((t: { tag: string }) => t.tag),
    meta?.organization
  );
  args[7] = current;
  return persistPage(...args);
}

async function persistPage(
  id: number,
  title: string,
  content: string,
  path: string,
  locale = 'en',
  revisionMeta?: WikiRevisionMetaInput,
  tags: string[] = [],
  previous?: Omit<WikiPage, 'tags'> & { tags?: { tag: string }[] }
) {
  const before = previous && { ...previous, tags: previous.tags?.map((t) => t.tag) };
  const { summary, events } = membershipChanges(before, { id, title, path, tags });
  const record = await prepareCategoryHistory(id, events);
  if (
    summary &&
    revisionMeta &&
    !path.startsWith('__trash__/') &&
    !previous?.path.startsWith('__trash__/')
  ) {
    revisionMeta = {
      ...revisionMeta,
      editMessage: [revisionMeta.editMessage, summary].filter(Boolean).join(' / '),
    };
  }
  console.log('[updateWikiPageWithPath] CALLED:', {
    id,
    title,
    path,
    locale,
    hasRevisionMeta: Boolean(revisionMeta),
    revisionMeta,
    contentLength: content.length,
    contentPreview: content.slice(0, 120),
  });

  const beforeHistory = revisionMeta ? await getRawWikiPageHistory(id, 0, 10) : null;

  const previousLatestVersionId = beforeHistory?.trail[0]?.versionId ?? null;

  let previousContentForByteDiff = revisionMeta?.previousContentForByteDiff;

  if (revisionMeta && previousContentForByteDiff === undefined) {
    const beforePageRes = await getPageContentById(id);
    previousContentForByteDiff = beforePageRes?.data?.pages?.single?.content ?? '';
  }

  const byteSize = revisionMeta ? getUtf8ByteLength(content) : null;
  const byteDiff =
    revisionMeta && byteSize !== null
      ? byteSize - getUtf8ByteLength(previousContentForByteDiff)
      : null;

  console.log('[updateWikiPageWithPath] BEFORE history:', {
    id,
    previousLatestVersionId,
    byteSize,
    byteDiff,
    history: beforeHistory ? summarizeHistory(beforeHistory) : null,
  });

  const autoDescription = extractDescription(content, 120);

  const updateRes = await gql(
    `
    mutation UpdatePage(
      $id: Int!
      $title: String!
      $content: String!
      $path: String!
      $locale: String!
      $tags: [String!]!
      $description: String!
      $editor: String!
      $isPrivate: Boolean!
    ) {
      pages {
        update(
          id: $id
          title: $title
          content: $content
          path: $path
          locale: $locale
          tags: $tags
          description: $description
          editor: $editor
          isPrivate: $isPrivate
          isPublished: true
        ) {
          responseResult {
            succeeded
            message
          }
        }
      }
    }
    `,
    {
      id,
      title,
      content: storedBody(title, content),
      path,
      locale,
      tags,
      description: autoDescription,
      editor: 'markdown',
      isPrivate: false,
    },
    { auth: 'required' }
  );

  console.log('[updateWikiPageWithPath] updateRes:', JSON.stringify(updateRes, null, 2));

  const result = updateRes?.data?.pages?.update?.responseResult;

  if (!result?.succeeded) {
    console.error('[updateWikiPageWithPath] update failed:', {
      result,
      errors: updateRes?.errors,
    });
    throw new Error(result?.message || updateRes?.errors?.[0]?.message || '문서 변경 실패');
  }

  await record?.();
  if (updateRes?.errors?.length) {
    console.warn(
      '[updateWikiPageWithPath] GraphQL returned errors but update succeeded:',
      updateRes.errors
    );
  }

  if (revisionMeta) {
    const newRevision = await waitForRevisionAfterUpdate({
      pageId: id,
      previousLatestVersionId,
      maxAttempts: 15,
      delayMs: 400,
    });

    console.log('[updateWikiPageWithPath] newRevision selected:', newRevision);

    if (!newRevision) {
      console.error('[updateWikiPageWithPath] latest revision not found, meta not saved:', {
        pageId: id,
        previousLatestVersionId,
        editMessage: revisionMeta.editMessage,
        isMinor: revisionMeta.isMinor,
        byteSize,
        byteDiff,
      });

      return updateRes;
    }

    await saveWikiRevisionMeta({
      pageId: id,
      versionId: newRevision.versionId,
      authorId: newRevision.authorId ?? null,
      authorName: newRevision.authorName ?? null,
      editMessage: revisionMeta.editMessage,
      isMinor: revisionMeta.isMinor ?? false,
      byteSize,
      byteDiff,
    });

    const afterMetas = await getWikiRevisionMetas(id);
    console.log('[updateWikiPageWithPath] metas after save:', afterMetas);
  }

  return updateRes;
}

async function getRawWikiPageHistory(
  pageId: number,
  offsetPage = 0,
  offsetSize = 50
): Promise<{
  total: number;
  trail: WikiPageHistoryItem[];
}> {
  const res = await gql(
    `
    query ($id: Int!, $offsetPage: Int, $offsetSize: Int) {
      pages {
        history(id: $id, offsetPage: $offsetPage, offsetSize: $offsetSize) {
          total
          trail {
            versionId
            versionDate
            authorId
            authorName
            actionType
            valueBefore
            valueAfter
          }
        }
      }
    }
    `,
    {
      id: pageId,
      offsetPage,
      offsetSize,
    },
    { auth: 'public' }
  );

  return {
    total: res?.data?.pages?.history?.total ?? 0,
    trail: res?.data?.pages?.history?.trail ?? [],
  };
}

async function waitForNewWikiRevision({
  pageId,
  previousLatestVersionId,
  preferNonInitial = false,
  maxAttempts = 10,
  delayMs = 300,
}: {
  pageId: number;
  previousLatestVersionId: number | null;
  preferNonInitial?: boolean;
  maxAttempts?: number;
  delayMs?: number;
}): Promise<WikiPageHistoryItem | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const history = await getRawWikiPageHistory(pageId, 0, 10);

    const changedRevisions = history.trail.filter(
      (item) => item.versionId !== previousLatestVersionId
    );

    const preferredRevision = preferNonInitial
      ? changedRevisions.find((item) => item.actionType !== 'initial')
      : changedRevisions[0];

    if (preferredRevision) {
      return preferredRevision;
    }

    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  return null;
}

async function createWikiPage(
  title: string,
  path: string,
  content: string,
  tags: string[],
  locale = 'en'
) {
  if ((title.startsWith('틀:') || path.startsWith('틀:')) && !(await pageAccess(path)).canCreate) {
    throw new Error('틀 생성 권한이 없습니다.');
  }
  const placeholderContent = '<!-- initial placeholder -->';

  console.log('[createWikiPage] CALLED:', {
    title,
    path,
    locale,
    contentLength: content.length,
    contentPreview: content.slice(0, 120),
  });

  const createRes = await gql(
    `
    mutation CreatePage(
      $title: String!
      $path: String!
      $content: String!
      $locale: String!
      $tags: [String!]!
      $description: String!
      $editor: String!
      $isPrivate: Boolean!
    ) {
      pages {
        create(
          title: $title
          path: $path
          content: $content
          locale: $locale
          tags: $tags
          description: $description
          editor: $editor
          isPublished: true
          isPrivate: $isPrivate
        ) {
          responseResult {
            succeeded
            message
          }
          page {
            id
            path
          }
        }
      }
    }
    `,
    {
      title,
      path,
      content: placeholderContent,
      locale,
      tags,
      description: '',
      editor: 'markdown',
      isPrivate: false,
    },
    { auth: 'required' }
  );

  console.log('[createWikiPage] createRes:', JSON.stringify(createRes, null, 2));

  if (createRes?.errors?.length) {
    console.error('[createWikiPage] GraphQL errors:', createRes.errors);
    return createRes;
  }

  const result = createRes?.data?.pages?.create?.responseResult;
  const createdPage = createRes?.data?.pages?.create?.page;

  console.log('[createWikiPage] result:', result);
  console.log('[createWikiPage] createdPage:', createdPage);

  if (!result?.succeeded || !createdPage?.id) {
    console.error('[createWikiPage] create failed or page id missing:', {
      result,
      createdPage,
    });

    return createRes;
  }

  const historyAfterCreate = await getRawWikiPageHistory(createdPage.id, 0, 10);

  console.log('[createWikiPage] history immediately after create:', {
    pageId: createdPage.id,
    history: summarizeHistory(historyAfterCreate),
  });

  console.log('[createWikiPage] now update placeholder page with real content');

  const updateRes = await persistPage(
    createdPage.id,
    title,
    content,
    path,
    locale,
    {
      editMessage: content.startsWith('#넘겨주기 [[wiki:')
        ? '넘겨주기 문서 생성'
        : '신규 문서 생성',
      isMinor: false,
      previousContentForByteDiff: '',
    },
    tags
  );

  const saved = updateRes?.data?.pages?.update?.responseResult;
  if (!saved?.succeeded) {
    const reason = saved?.message || updateRes?.errors?.[0]?.message || '본문 저장 실패';
    throw new Error(`문서가 생성됐지만 본문을 저장하지 못했습니다. ${reason}`);
  }

  const historyAfterUpdate = await getRawWikiPageHistory(createdPage.id, 0, 10);
  const metasAfterUpdate = await getWikiRevisionMetas(createdPage.id);

  console.log('[createWikiPage] history after update:', {
    pageId: createdPage.id,
    history: summarizeHistory(historyAfterUpdate),
  });

  console.log('[createWikiPage] metas after update:', metasAfterUpdate);

  return createRes;
}

export async function listPages() {
  return gql(
    `
    query ($locale: String!) {
      pages {
        list(locale: $locale) {
          id
          path
          title
        }
      }
    }
    `,
    { locale: 'en' },
    { auth: 'public' }
  );
}

type PathMove = { id: number; from: string; to: string };

async function movePage({ id, from, to }: PathMove) {
  const current = (await getPageContentById(id)).data?.pages?.single;
  if (current?.path !== from) throw new Error('문서 경로가 변경되었습니다. 다시 확인해 주세요.');
  const response = await gql(
    `mutation MovePage($id: Int!, $path: String!) {
      pages {
        move(id: $id, destinationPath: $path, destinationLocale: "en") {
          responseResult { succeeded message }
        }
      }
    }`,
    { id, path: to },
    { auth: 'required' }
  );
  const result = response?.data?.pages?.move?.responseResult;
  if (!result?.succeeded)
    throw new Error(result?.message || response?.errors?.[0]?.message || '문서 이동 실패');
}

// Wiki.js는 update에서 본문을 저장한 뒤 경로를 변경한다. 먼저 이동하고 실패하면 역순으로 복구한다.
async function saveRenamedPage(
  source: Omit<WikiPage, 'tags'> & { tags?: { tag: string }[] },
  destination: WikiPage,
  content: string,
  revision: WikiRevisionMetaInput
) {
  const overwrite = source.id !== destination.id;
  if (
    destination.path.startsWith(source.path + '/') ||
    source.path.startsWith(destination.path + '/')
  )
    return { error: '상위 문서와 하위 문서 사이에는 덮어쓸 수 없습니다.' };
  if (overwrite && !(await pageAccess(source.path)).canDelete)
    return { error: '원본 문서를 휴지통으로 옮길 권한이 없습니다.' };
  const list = await listPages();
  const pages: WikiPage[] = list?.data?.pages?.list;
  if (list?.errors?.length || !Array.isArray(pages))
    return { error: '하위 문서 목록을 확인하지 못했습니다.' };
  const paths = new Set(pages.map((p) => p.path));
  const moves: PathMove[] = pages
    .filter((p) => p.path.startsWith(source.path + '/'))
    .map((p) => ({
      id: p.id,
      from: p.path,
      to: destination.path + p.path.slice(source.path.length),
    }));
  for (const move of moves)
    if (
      !(await pageAccess(move.from)).canEdit ||
      (!(await isAdmin()) && (await activeProtection(move.from)))
    )
      return { error: '하위 문서의 편집 권한을 확인해 주세요. /' + move.from };
  const collision = moves.find((m) => paths.has(m.to));
  if (collision) return { error: '같은 경로에 하위 문서가 있습니다. /' + collision.to };
  moves.push({
    id: source.id,
    from: source.path,
    to: overwrite
      ? '__trash__/' + source.path + '__merged__' + source.id + '-' + Date.now()
      : destination.path,
  });
  const removal = overwrite
    ? await prepareCategoryHistory(
        source.id,
        membershipChanges(
          { ...source, tags: source.tags?.map((t) => t.tag) },
          { ...source, tags: [] }
        ).events
      )
    : undefined;
  const completed: PathMove[] = [];
  try {
    for (const move of moves) {
      await movePage(move);
      completed.push(move);
    }
    const current = (await getPageContentById(destination.id)).data?.pages?.single;
    if (current?.path !== destination.path || !(await pageAccess(destination.path)).canEdit)
      throw new Error('대상 문서의 경로나 권한이 변경되었습니다.');
    await updateWikiPageWithPath(
      destination.id,
      destination.title,
      content,
      destination.path,
      'en',
      revision
    );
    await removal?.();
    return { path: destination.path };
  } catch (error) {
    const failed: string[] = [];
    for (const { id, from, to } of completed.reverse()) {
      try {
        await movePage({ id, from: to, to: from });
      } catch {
        failed.push(from);
      }
    }
    if (failed.length)
      return { error: '저장 실패 후 다음 경로를 복구하지 못했습니다. ' + failed.join(', ') };
    return { error: error instanceof Error ? error.message : '문서를 이동하지 못했습니다.' };
  }
}

export async function getPageContentById(id: number) {
  const res = await gql(
    `
    query ($id: Int!) {
      pages {
        single(id: $id) {
          tags { tag }
          id
          title
          path
          content
          render
          createdAt
          updatedAt
          authorId
          authorName
        }
      }
    }
    `,
    { id },
    { auth: 'public' }
  );

  if (res?.errors?.length) {
    console.error('[getPageContentById] GraphQL errors:', res.errors);
  }

  const page = res?.data?.pages?.single;
  if (page && pageCategory(page.title)) page.content = visibleBody(page.title, page.content);

  return res;
}

export async function deleteWikiPage(pageId: number) {
  if (devMode) throw new Error('테스트 문서는 휴지통으로만 이동할 수 있습니다.');
  const page = (await getPageContentById(pageId)).data?.pages?.single;
  if (!page || !(await pageAccess(page.path)).canDelete)
    throw new Error('문서를 삭제할 권한이 없습니다.');
  return gql(
    `
    mutation ($id: Int!) {
      pages {
        delete(id: $id) {
          responseResult {
            succeeded
            message
          }
        }
      }
    }
    `,
    { id: pageId },
    { auth: 'required' }
  );
}

export async function softDeleteWikiPage(pageId: number, currentPath: string) {
  return withPageLocks([pageId], () => deleteLocked(pageId, currentPath));
}
async function deleteLocked(pageId: number, currentPath: string) {
  const ts = formatDeleteTimestamp();
  const trashPath = `__trash__/${currentPath}__deleted__${ts}`;
  const pageRes = await getPageContentById(pageId);
  const page = pageRes.data.pages.single;

  if (!page || page.path !== currentPath || !(await pageAccess(page.path)).canDelete)
    throw new Error('문서를 삭제할 권한이 없습니다.');
  return persistPage(
    pageId,
    page.title,
    page.content,
    trashPath,
    'en',
    {
      editMessage: '문서 삭제',
      isMinor: false,
      previousContentForByteDiff: page.content,
    },
    page.tags.map((t: { tag: string }) => t.tag),
    page
  );
}

export async function fetchRecentPages(limit = 5): Promise<any[]> {
  const res = await gql(
    `
    query ($limit: Int!) {
      pages {
        list(limit: $limit, orderBy: UPDATED, orderByDirection: DESC) {
          id
          title
          path
        }
      }
    }
    `,
    { limit },
    { auth: 'public' }
  );

  return res?.data?.pages?.list ?? [];
}

export interface SearchResultItem {
  id: number;
  title: string;
  description: string;
  path: string;
  locale: string;
}

export async function searchSuggestions(query: string) {
  const text = query.trim();
  if (!text) return [];
  const [pages, matches] = await Promise.all([
    fetchAllPages(),
    searchWikiPages(text).catch(() => []),
  ]);
  return mergeDocumentResults(pages, text, matches).slice(0, 50);
}

export async function searchWikiPages(query: string): Promise<SearchResultItem[]> {
  const trimmed = query.trim();

  if (!trimmed) {
    return [];
  }

  const res = await gql(
    `
    query ($query: String!) {
      pages {
        search(query: $query) {
          results {
            id
            title
            description
            path
            locale
          }
        }
      }
    }
    `,
    { query },
    { auth: 'public' }
  );

  const allResults = res?.data?.pages?.search.results ?? res?.pages?.search?.results ?? [];

  const withoutDeletedResults = allResults.filter(
    (page: SearchResultItem) => !page.path.startsWith('__trash__/')
  );

  return withoutDeletedResults;
}

export type WikiPageVersion = {
  versionId: number;
  pageId: number;
  title: string;
  description: string;
  path: string;
  locale: string;
  content: string;
  contentType: string;
  editor: string;
  tags: string[];
  isPrivate: boolean;
  isPublished: boolean;
  authorId: string;
  authorName: string;
  action: string;
  createdAt: string;
  versionDate: string;
};

export type WikiPageHistory = {
  categoryChanges?: WikiPageHistoryItem[];
  total: number;
  trail: WikiPageHistoryItem[];
};

export type WikiEditLogItem = {
  pageId: number;
  versionId: number;
  authorId: number | null;
  authorName: string | null;
  editMessage: string | null;
  isMinor: boolean;
  byteSize: number | null;
  byteDiff: number | null;
  createdAt: string;
};

export type WikiEditLogsResult = {
  logs: WikiEditLogItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

export async function getWikiEditLogs(
  page: number,
  limit: number,
  filters?: {
    author?: string;
    target?: string;
    type?: string;
    from?: string;
    to?: string;
  }
) {
  const allPages = await fetchAllPagesForLogs();

  const histories = await Promise.all(
    allPages.map(async (wikiPage) => {
      try {
        const history = await getWikiPageHistory(wikiPage.id);

        return history.trail.map((item) => {
          const computedType = getEditLogActionType({
            versionId: item.versionId,
            actionType: item.actionType ?? null,
            valueBefore: item.valueBefore ?? null,
            valueAfter: item.valueAfter ?? null,
            editMessage: item.editMessage ?? null,
          });

          return {
            pageId: wikiPage.id,
            pageTitle: wikiPage.title,
            pagePath: wikiPage.path,

            versionId: item.versionId,
            authorId: item.authorId,
            authorName: item.displayAuthorName ?? item.authorName,
            editMessage: item.editMessage ?? null,
            isMinor: item.isMinor ?? false,
            byteSize: item.byteSize ?? null,
            byteDiff: item.byteDiff ?? null,
            createdAt: item.displayDate ?? item.versionDate,

            // 프론트가 보는 actionType을 보정된 값으로 반환
            actionType: computedType,

            // 원본 Wiki.js actionType도 필요하면 확인 가능
            rawActionType: item.actionType ?? null,

            valueBefore: item.valueBefore ?? null,
            valueAfter: item.valueAfter ?? null,

            computedType,
          };
        });
      } catch (error) {
        return [];
      }
    })
  );

  let logs = histories.flat();

  logs = logs.filter((log) => {
    if (filters?.author) {
      const author = log.authorName ?? '';

      if (!author.toLowerCase().includes(filters.author.toLowerCase())) {
        return false;
      }
    }

    if (filters?.target) {
      const title = log.pageTitle ?? '';
      const path = log.pagePath ?? '';
      const keyword = filters.target.toLowerCase();

      if (!title.toLowerCase().includes(keyword) && !path.toLowerCase().includes(keyword)) {
        return false;
      }
    }

    if (filters?.type) {
      if (log.actionType !== filters.type) {
        return false;
      }
    }

    if (filters?.from) {
      const fromDate = new Date(filters.from);
      const createdAt = new Date(log.createdAt);

      if (createdAt < fromDate) {
        return false;
      }
    }

    if (filters?.to) {
      const toDate = new Date(filters.to);
      toDate.setDate(toDate.getDate() + 1);

      const createdAt = new Date(log.createdAt);

      if (createdAt >= toDate) {
        return false;
      }
    }

    return true;
  });

  logs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const total = logs.length;
  const start = (page - 1) * limit;
  const paginatedLogs = logs.slice(start, start + limit);

  return {
    logs: paginatedLogs,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

function isTrashPath(path: string | null | undefined) {
  return Boolean(path?.startsWith('__trash__/'));
}

function getEditLogActionType(log: {
  versionId: number;
  actionType: string | null;
  valueBefore: string | null;
  valueAfter: string | null;
  editMessage?: string | null;
}) {
  if (log.editMessage === '문서 삭제') {
    return 'delete';
  }

  if (log.editMessage === '문서 복구') {
    return 'restore';
  }

  if (log.actionType === 'move' || log.actionType === 'moved') {
    const wasTrash = isTrashPath(log.valueBefore);
    const isTrash = isTrashPath(log.valueAfter);

    if (!wasTrash && isTrash) {
      return 'delete';
    }

    if (wasTrash && !isTrash) {
      return 'restore';
    }

    return 'move';
  }

  if (log.actionType === 'initial' || log.versionId === 1) {
    return 'create';
  }

  if (log.actionType === 'deleted') {
    return 'delete';
  }

  if (log.actionType === 'restored') {
    return 'restore';
  }

  return 'edit';
}

async function getCurrentWikiPageAuthor(pageId: number): Promise<{
  authorId: number | null;
  authorName: string | null;
}> {
  const res = await gql(
    `
    query ($id: Int!) {
      pages {
        single(id: $id) {
          id
          authorId
          authorName
        }
      }
    }
    `,
    { id: pageId },
    { auth: 'public' }
  );

  if (res?.errors?.length) {
    console.error('[getCurrentWikiPageAuthor] GraphQL errors:', res.errors);
  }

  const page = res?.data?.pages?.single;

  return {
    authorId: page?.authorId ?? null,
    authorName: page?.authorName ?? null,
  };
}

export async function getWikiPageHistory(
  pageId: number,
  offsetPage = 0,
  offsetSize = 50
): Promise<{
  total: number;
  trail: WikiPageHistoryItem[];
}> {
  const rawHistory = await getRawWikiPageHistory(pageId, offsetPage, offsetSize);

  const metas = await getWikiRevisionMetas(pageId);
  const currentAuthor = await getCurrentWikiPageAuthor(pageId);

  const metaByVersionId = new Map(metas.map((meta) => [meta.versionId, meta]));

  const rawTrail = rawHistory.trail;

  // 마지막 author는 버리고, current page의 최신 author를 앞에 붙인다.
  const shiftedAuthors = [
    {
      authorId: currentAuthor.authorId,
      authorName: currentAuthor.authorName,
    },
    ...rawTrail.slice(0, -1).map((item) => ({
      authorId: item.authorId ?? null,
      authorName: item.authorName ?? null,
    })),
  ];

  const mergedTrail = rawTrail.map((item, index) => {
    const meta = metaByVersionId.get(item.versionId);
    const displayAuthor = shiftedAuthors[index];

    return {
      ...item,

      editMessage: meta?.editMessage ?? null,
      isMinor: meta?.isMinor ?? false,

      byteSize: meta?.byteSize ?? null,
      byteDiff: meta?.byteDiff ?? null,
      displayDate: meta?.createdAt ?? item.versionDate,

      displayAuthorId: displayAuthor?.authorId ?? item.authorId ?? null,
      displayAuthorName: displayAuthor?.authorName ?? item.authorName ?? 'Unknown',
    };
  });

  return {
    total: mergedTrail.length,
    trail: mergedTrail,
  };
}

export async function getWikiPageVersion(
  pageId: number,
  versionId: number
): Promise<WikiPageVersion | null> {
  const res = await gql(
    `
    query ($pageId: Int!, $versionId: Int!) {
      pages {
        version(pageId: $pageId, versionId: $versionId) {
          versionId
          pageId
          title
          description
          path
          locale
          content
          contentType
          editor
          tags
          isPrivate
          isPublished
          authorId
          authorName
          action
          createdAt
          versionDate
        }
      }
    }
    `,
    {
      pageId,
      versionId,
    },
    { auth: 'public' }
  );

  const version = res?.data?.pages?.version;
  if (version && pageCategory(version.title))
    version.content = visibleBody(version.title, version.content);
  return version ?? null;
}

export async function checkPageWasDeleted(targetPath: string): Promise<boolean> {
  const res = await gql(`
    query {
      pages {
        list(limit: 5000) {
          path
        }
      }
    }
  `);

  const pages = res?.data?.pages?.list || [];

  const trashPrefix = `__trash__/${targetPath}__deleted__`;

  return pages.some((p: { path: string }) => p.path.startsWith(trashPrefix));
}

export async function saveDocument(...args: Parameters<typeof saveLocked>) {
  const { sourceId, overwriteId } = args[3];
  return withPageLocks([sourceId, overwriteId], () => saveLocked(...args));
}
async function saveLocked(
  title: string,
  parent: string,
  content: string,
  options: {
    organization?: Organization;
    baseVersion?: string;
    targetVersion?: string;
    sourceId?: number;
    sourcePath?: string;
    overwriteId?: number;
    editMessage?: string | null;
    isMinor?: boolean;
  }
) {
  const { sourceId, sourcePath, overwriteId } = options;
  if (!content.trim() && !pageCategory(title)) return { error: '본문을 입력해 주세요.' };
  if (
    parent &&
    parent.split('/').some((part) => !part || part === '__trash__' || part === '.' || part === '..')
  )
    return { error: '상위 문서 경로가 올바르지 않습니다.' };
  if (title.startsWith('분류:') && !validCategory(pageCategory(title)))
    return { error: '유효한 분류 이름을 입력해 주세요.' };
  const source =
    sourceId === undefined ? null : (await getPageContentById(sourceId)).data?.pages?.single;
  if (sourceId !== undefined) {
    if (!source || source.path.startsWith('__trash__/') || source.path !== sourcePath)
      return { error: '원본 문서의 위치가 변경되었습니다. 문서를 다시 확인해 주세요.' };
    if (!(await pageAccess(source.path)).canEdit)
      return { error: '원본 문서를 편집할 권한이 없습니다.' };
    const conflict = changedPage(source, options.baseVersion);
    if (conflict) return conflict;
  }
  if (
    source &&
    (source.title !== title || parentPath(source.path) !== parent) &&
    !(await isAdmin()) &&
    (await activeProtection(source.path))
  )
    return { error: '보호 중인 문서는 관리자만 이동할 수 있습니다.' };
  const moved = source && parentPath(source.path) !== parent;
  if (
    moved &&
    (!(await pageAccess(source.path)).canMove ||
      parent === source.path ||
      parent.startsWith(source.path + '/'))
  )
    return { error: '이 위치로 문서를 옮길 수 없습니다.' };
  const unchanged = source?.title === title && !moved;
  const slug = childSlug(title, parent);
  if (!unchanged && (!slug || slug === '틀:' || (!parent && ['allpages', 'wanted'].includes(slug))))
    return { error: '유효한 문서 이름을 입력하세요.' };
  const path: string = unchanged ? source.path : parent ? parent + '/' + slug : slug;
  if (moved && !(await pageAccess(path)).canCreate)
    return { error: '새 경로에 문서를 만들 권한이 없습니다.' };
  const revision = {
    organization: options.organization,
    editMessage: options.editMessage?.trim() || null,
    isMinor: options.isMinor ?? false,
  };
  const findExisting = async () =>
    findDocumentConflict(await fetchAllPages(), title, parent, sourceId);
  const conflict = async (page: WikiPage) => ({
    conflict: { ...page, canEdit: (await pageAccess(page.path)).canEdit },
  });
  const pages = unchanged && !pageCategory(title) ? [] : await fetchAllPages();
  const page = unchanged ? undefined : findDocumentConflict(pages, title, parent, sourceId);
  const category = pageCategory(page?.title ?? title);
  if (!content.trim() && !category) return { error: '본문을 입력해 주세요.' };
  if (category && options.organization?.categories.length) {
    const branch = categoryBranch(categoryIndex(pages), category);
    if (options.organization.categories.some((n) => branch.has(categoryName(n))))
      return { error: '현재 분류와 하위 분류는 상위 분류로 지정할 수 없습니다.' };
  }
  if (page) {
    if (page.id !== overwriteId || !(await pageAccess(page.path)).canEdit) return conflict(page);
    const target = (await getPageContentById(page.id)).data?.pages?.single;
    if (!target || target.path !== page.path)
      return { error: '덮어쓸 문서의 위치가 변경되었습니다.' };
    const stale = changedPage(target, options.targetVersion);
    if (stale) return stale;
    const overwriteRevision = { ...revision, editMessage: revision.editMessage || '문서 덮어쓰기' };
    if (source) return saveRenamedPage(source, page, content, overwriteRevision);
    await updateWikiPageWithPath(page.id, page.title, content, page.path, 'en', overwriteRevision);
    return { path: page.path };
  }
  if (overwriteId !== undefined)
    return { error: '기존 문서가 변경되었습니다. 다시 저장해 주세요.' };
  if (source) {
    if (source.path !== path)
      return saveRenamedPage(source, { id: source.id, path, title }, content, revision);
    await updateWikiPageWithPath(source.id, title, content, path, 'en', revision);
    return { path };
  }
  if (!(await pageAccess(path)).canCreate)
    return { error: '이 위치에 문서를 만들 권한이 없습니다.' };
  const response = await createWikiPage(title, path, content, pageTags([], options.organization));
  const result = response?.data?.pages?.create?.responseResult;
  if (result?.succeeded) return { path };
  const concurrent = await findExisting();
  if (concurrent) return conflict(concurrent);
  return { error: String(result?.message ?? '문서를 만들지 못했습니다.') };
}

export async function changeMembership(id: number, path: string, add: string[], remove: string[]) {
  return withPageLocks([id], () => changeMembershipLocked(id, path, add, remove));
}
async function changeMembershipLocked(id: number, path: string, add: string[], remove: string[]) {
  if (path.startsWith('__trash__/') || !(await pageAccess(path)).canEdit)
    return { error: '선택한 문서를 편집할 권한이 없습니다.' };
  const current = (await getPageContentById(id)).data?.pages?.single;
  if (!current || current.path !== path)
    return { error: '문서가 변경되었습니다. 새로고침해 주세요.' };
  const tags: string[] = current.tags.map((t: { tag: string }) => t.tag);
  const before = organization(tags);
  const categories = new Set(before.categories);
  for (const n of remove) categories.delete(categoryName(n));
  for (const n of add) {
    const name = categoryName(n);
    if (!validCategory(name)) return { error: '분류 이름을 확인해 주세요.' };
    categories.add(name);
  }
  const added = [...categories].filter((n) => !before.categories.includes(n));
  const removed = before.categories.filter((n) => !categories.has(n));
  const category = pageCategory(current.title);
  if (category && added.length) {
    const pages = await fetchAllPages();
    if (!pages.some((p) => p.id === id))
      return { error: '분류 정보를 확인할 수 없습니다. 다시 시도해 주세요.' };
    const excluded = categoryBranch(categoryIndex(pages), category);
    if (added.some((n) => excluded.has(n)))
      return { error: '현재 분류와 하위 분류는 상위 분류로 지정할 수 없습니다.' };
  }
  if (added.length || removed.length) {
    await persistPage(
      id,
      current.title,
      current.content,
      path,
      'en',
      {
        isMinor: false,
        previousContentForByteDiff: current.content,
      },
      pageTags(tags, { ...before, categories: [...categories] }),
      current
    );
  }
  return { success: true };
}

// Wiki.js snapshots the state before each change. The next entry holds this edit's result.
export async function readPublishedRevision(pageId: number, versionId: number) {
  if (![pageId, versionId].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647))
    return null;
  const current = (await getPageContentById(pageId)).data?.pages?.single;
  if (!current || current.path.startsWith('__trash__/')) return null;
  const { rows } = await pool.query(
    `SELECT h."createdAt",m.edit_message,m.created_at,
    (SELECT min(n.id) FROM "pageHistory" n WHERE n."pageId"=h."pageId" AND n.id>h.id) AS next
    FROM "pageHistory" h LEFT JOIN wiki_revision_meta m ON m.page_id=h."pageId" AND m.version_id=h.id
    WHERE h."pageId"=$1 AND h.id=$2`,
    [pageId, versionId]
  );
  const row = rows[0];
  if (!row) return null;
  const snapshot = row.next ? await getWikiPageVersion(pageId, row.next) : current;
  if (
    !snapshot ||
    (row.next && snapshot.pageId !== pageId) ||
    snapshot.path.startsWith('__trash__/')
  )
    return null;
  return {
    title: String(snapshot.title),
    content: String(snapshot.content),
    author: String(snapshot.authorName ?? ''),
    authorId: snapshot.authorId,
    path: String(current.path),
    baseVersion: String(current.updatedAt),
    latest: !row.next,
    date: new Date(row.created_at ?? row.createdAt).toISOString(),
    summary: row.edit_message as string | null,
  };
}

export async function restoreRevision(pageId: number, versionId: number, baseVersion: string) {
  return withPageLocks([pageId], async () => {
    const revision = await readPublishedRevision(pageId, versionId);
    if (!revision || revision.latest) return { error: '복원할 수 없는 판입니다.' };
    if (!(await pageAccess(revision.path)).canEdit)
      return { error: '문서를 편집할 권한이 없습니다.' };
    if (revision.baseVersion !== baseVersion)
      return { error: '문서가 변경되었습니다. 최신판을 확인한 뒤 다시 시도하세요.' };
    const current = (await getPageContentById(pageId)).data?.pages?.single;
    if (!current || current.updatedAt !== baseVersion || current.path !== revision.path)
      return { error: '문서가 변경되었습니다.' };
    if (current.content === revision.content) return { error: '이미 최신판과 본문이 같습니다.' };
    if (!revision.content.trim() && !pageCategory(current.title))
      return { error: '공란으로 복원할 수 없습니다.' };
    await updateWikiPageWithPath(pageId, current.title, revision.content, current.path, 'en', {
      editMessage: versionId + '번 판으로 본문 복원',
      isMinor: false,
      previousContentForByteDiff: current.content,
    });
    return { path: revision.path };
  });
}

async function canViewDeletedLog(original: string, trash: string) {
  const access = await pageAccess(original);
  return access.canCreate && access.canDelete && (await pageAccess(trash)).canMove;
}

export async function deletedLogPages() {
  const result = await listPages();
  if (!result?.data?.pages?.list) throw new Error('휴지통을 조회하지 못했습니다.');
  const pages: WikiPage[] = result.data.pages.list;
  const deleted = [];
  for (const page of pages) {
    const entry = trashEntry(page.path);
    if (!entry || !(await canViewDeletedLog(entry.original, page.path))) continue;
    deleted.push(page);
  }
  return deleted;
}

export async function restoreTestPage(id: number, expected: string) {
  if (!devMode || !Number.isSafeInteger(id) || id <= 0) return false;
  return withPageLocks([id], async () => {
    const entry = trashEntry(expected);
    if (!entry || entry.merged || !(await canViewDeletedLog(entry.original, expected)))
      return false;
    const page = (await getPageContentById(id)).data?.pages?.single;
    if (
      !page ||
      page.path !== expected ||
      (await pool.query('select 1 from pages where path=$1', [entry.original])).rowCount
    )
      return false;
    await persistPage(
      id,
      page.title,
      page.content,
      entry.original,
      'en',
      { editMessage: '문서 복구', previousContentForByteDiff: page.content },
      page.tags.map((t: { tag: string }) => t.tag),
      page
    );
    return true;
  });
}
