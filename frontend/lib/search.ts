import { pool } from './db';

export function searchTerms(query: string) {
  return query
    .replaceAll('\0', '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
    .map((term) => term.slice(0, 100));
}

// 모든 말이 제목이나 본문에 있는 공개 문서. 제목, 본문, 넘겨주기 순서이고 그 안에서는 최근 수정순.
// ponytail: 색인 없이 전체 본문을 훑고 결과를 모두 돌려준다. 문서가 수만 건이 되면 pg_trgm 색인과 LIMIT.
export async function searchBodies(query: string, ids: number[], bodyOnly = false) {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const { rows } = await pool.query<{ id: number; excerpt: string }>(
    `
 SELECT id,
 regexp_replace(substring(body from greatest(coalesce(found,1)-40,1) for 120),'\\s+',' ','g') AS excerpt
 FROM (
   SELECT p.id,p."updatedAt",b.body,concat_ws(' ',p.title,replace(p.title,' ','')) AS names,
   (SELECT min(nullif(strpos(lower(b.body),lower(w)),0)) FROM unnest($3::text[]) w) AS found
   FROM pages p,LATERAL (SELECT replace(p.content,'<!-- wiki:empty-category -->','') AS body) b
   WHERE p.id=ANY($1::int[]) AND NOT p."isPrivate" AND p."isPublished" AND p."localeCode"='en'
   AND left(p.path,10)<>'__trash__/'
   AND CASE WHEN $4::boolean THEN b.body ILIKE ALL($2::text[])
   ELSE concat_ws(' ',p.title,replace(p.title,' ',''),b.body) ILIKE ALL($2::text[]) END
 ) hits
 ORDER BY body ~* '^\\s*#(넘겨주기|redirect)',names ILIKE ALL($2::text[]) DESC,
 "updatedAt"::timestamptz DESC,id`,
    [ids, terms.map((t) => '%' + t.replace(/[\\%_]/g, '\\$&') + '%'), terms, bodyOnly]
  );
  return rows;
}
