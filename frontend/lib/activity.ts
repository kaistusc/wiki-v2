import { ensurePolicies } from './policies';
import { pool } from './db';
import { ensureCategoryHistory } from './categoryHistory';

export type Activity = {
  id: number;
  page: number;
  title: string;
  path: string;
  author: string;
  actor: number;
  stamp: Date;
  kind: string;
  message: string | null;
  minor: boolean;
  bytes: number | null;
};
export async function activity(ids: number[], filters: Record<string, string>, offset: number) {
  await Promise.all([ensureCategoryHistory(), ensurePolicies()]);
  const { rows } = await pool.query<Activity>(
    `
 WITH entries AS (
 SELECT h.id,h."pageId" AS page,h."createdAt"::timestamptz AS stamp,
 lead(h."authorId",1,p."authorId") OVER w AS actor,
 h.path AS previous,lead(h.path,1,p.path) OVER w AS destination,
 m.edit_message AS message,m.is_minor AS minor,m.byte_diff AS bytes,h.action
 FROM "pageHistory" h JOIN pages p ON p.id=h."pageId"
 LEFT JOIN wiki_revision_meta m ON m.page_id=p.id AND m.version_id=h.id
 WHERE p.id=ANY($1::int[])
 WINDOW w AS (PARTITION BY p.id ORDER BY h.id)
 ), events AS (
 SELECT id,page,actor,stamp,message,minor,bytes,
 CASE WHEN message='문서 삭제' OR (left(destination,10)='__trash__/' AND previous<>destination) THEN '삭제'
 WHEN message='문서 복구' OR (left(previous,10)='__trash__/' AND previous<>destination) THEN '복구'
 WHEN previous<>destination THEN '이동'
 WHEN message LIKE '%번 판으로 본문 복원' THEN '복원'
 WHEN message LIKE '%문서 생성%' OR action='initial' THEN '생성'
 ELSE '편집' END AS kind FROM entries
 UNION ALL
 SELECT -id::int,category_id,author_id,created_at,message,false,NULL,'분류 변경'
 FROM wiki_category_history WHERE category_id=ANY($1::int[]) AND source_id=ANY($1::int[])
 UNION ALL
 SELECT -1000000000-id::int,page_id,author_id,created_at,reason,false,NULL,
 CASE WHEN enabled THEN '보호' ELSE '보호 해제' END FROM wiki_protection_log WHERE page_id=ANY($1::int[])
 )
 SELECT e.*,p.path,p.title,u.name AS author FROM events e JOIN pages p ON p.id=e.page
 LEFT JOIN users u ON u.id=e.actor
 WHERE ($2='' OR e.actor::text=$2) AND ($3='' OR kind=$3)
 AND (NOT $4::boolean OR NOT coalesce(minor,false)) AND (NOT $5::boolean OR kind<>'편집')
 AND ($6='' OR position(lower($6) in lower(p.title||' '||coalesce(message,'')||' '||coalesce(u.name,'')))>0)
 AND ($7='' OR to_char(stamp AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD')>=$7)
 AND ($8='' OR to_char(stamp AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD')<=$8)
 AND ($10='' OR position(lower($10) in lower(p.title))>0)
 AND ($11='' OR position(lower($11) in lower(u.name))>0)
 ORDER BY stamp DESC,e.id DESC LIMIT 51 OFFSET $9`,
    [
      ids,
      filters.user || '',
      filters.type || '',
      filters.minor === '1',
      filters.log === '1',
      filters.q?.trim() || '',
      filters.from || '',
      filters.to || '',
      offset,
      filters.title?.trim() || '',
      filters.author?.trim() || '',
    ]
  );
  return rows;
}
