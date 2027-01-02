import { pool } from './db';
import { storageToEditor, type PageById } from './wikiLinkTransform';

export function searchTerms(query: string) {
  return query
    .replaceAll('\0', '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
    .map((term) => term.slice(0, 100));
}

// 모든 말이 제목, 경로, 본문, 본문이 가리키는 공개 문서 제목에 있는 공개 문서의 번호.
// 제목이 검색어와 같은 문서(띄어쓰기 무시)가 맨 앞이고, 그 뒤는 제목, 나머지, 넘겨주기 순서. 그 안에서는 최근 수정순.
// ponytail: 색인 없이 전체 본문을 훑고 번호를 모두 돌려준다. 문서가 수만 건이 되면 pg_trgm 색인과 LIMIT.
export async function searchBodies(query: string, ids: number[], bodyOnly = false) {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const { rows } = await pool.query<{ id: number }>(
    `
 SELECT p.id FROM pages p,LATERAL (SELECT concat_ws(' ',p.title,replace(p.title,' ','')) AS names,
   CASE WHEN strpos(p.content,'[[wiki:')=0 THEN replace(p.content,'<!-- wiki:empty-category -->','')
   ELSE concat_ws(' ',regexp_replace(p.content,'\\[\\[wiki:\\d+','[[','g'),
     (SELECT string_agg(t.title,' ') FROM regexp_matches(p.content,'\\[\\[wiki:(\\d{1,9})(?!\\d)','g') m
      JOIN pages t ON t.id=m[1]::int AND NOT t."isPrivate" AND t."isPublished" AND t."localeCode"='en'
      AND left(t.path,10)<>'__trash__/')) END AS body) s
 WHERE p.id=ANY($1::int[]) AND NOT p."isPrivate" AND p."isPublished" AND p."localeCode"='en'
 AND left(p.path,10)<>'__trash__/'
 AND CASE WHEN $4::boolean THEN s.body ILIKE ALL($2::text[])
 ELSE concat_ws(' ',s.names,p.path,s.body) ILIKE ALL($2::text[]) END
 ORDER BY lower(replace(p.title,' ',''))=lower(array_to_string($3::text[],'')) DESC,
 p.content ~* '^\\s*(#|1\\.\\s+)(넘겨주기|redirect)',s.names ILIKE ALL($2::text[]) DESC,
 p."updatedAt"::timestamptz DESC,p.id`,
    [ids, terms.map((t) => '%' + t.replace(/[\\%_]/g, '\\$&') + '%'), terms, bodyOnly]
  );
  return rows.map((row) => row.id);
}

// 링크를 제목으로 바꾼 뒤에 자른다. 볼 수 있는 문서(pageById)의 제목만 쓰고 번호는 남기지 않는다.
export function excerpt(content: string, terms: string[], pageById: PageById) {
  const text = storageToEditor(content.replace('<!-- wiki:empty-category -->', ''), pageById)
    .replace(/\[\[(?:wiki|missing):\d*\|?/g, '[[')
    .replace(/\[((?:\\.|[^[\]\\]){0,300})\]\(\/(?:docs\/|write\?title=)[^\s()]*\)/g, '$1')
    .replace(/\[((?:\\.|[^[\]\\]){1,300})\]\(https?:\/\/[^\s()]+\)/gi, '$1')
    .replace(/<?https?:\/\/[^<>\s]+>?/gi, (url) =>
      terms.some((term) => url.toLowerCase().includes(term.toLowerCase())) ? url : ' '
    )
    .replace(/^[ \t]{0,3}(?:#{1,6}|\\?[-*+])[ \t]+/gm, '')
    .replace(/^={2,6}([^=\n]{1,240})={2,6}[ \t]*$/gm, '$1')
    .replace(/\\([*_.()#-])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = text.toLowerCase();
  const found = terms.map((t) => lower.indexOf(t.toLowerCase())).filter((at) => at >= 0);
  const start = Math.max(0, (found.length ? Math.min(...found) : 0) - 40);
  return text.slice(start, start + 120).replace(/\[\[[^[\]]*\]?$/, '');
}

// 화면에 보이는 쪽의 발췌만 만든다.
export async function searchExcerpts(query: string, ids: number[], pageById: PageById) {
  const terms = searchTerms(query);
  const { rows } = await pool.query<{ id: number; content: string }>(
    `SELECT id,content FROM pages WHERE id=ANY($1::int[]) AND NOT "isPrivate" AND "isPublished"
 AND "localeCode"='en' AND left(path,10)<>'__trash__/'`,
    [ids]
  );
  return new Map(rows.map((row) => [row.id, excerpt(row.content, terms, pageById)]));
}
