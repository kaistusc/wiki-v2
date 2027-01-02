"""Import the 29 public edits between the December snapshot and rev 17608."""
import json
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

from legacy_source import transaction

REVISIONS = range(17580, 17609)
PAGES = {298, 301, 302, 1765, 2934, 5052}


def collect(result):
    pages = result['query']['pages']
    if set(map(int, pages)) != PAGES:
        raise ValueError('Unexpected set of pages')
    seen = set()
    for page in pages.values():
        for r in page['revisions']:
            slot = r['slots']['main']
            if (slot['contentmodel'] != 'wikitext' or r['userid'] != 12
                    or r['revid'] in seen or any(k.endswith('hidden') for k in r)):
                raise ValueError('Unreviewed revision')
            if len(slot['*'].encode()) != r['size']:
                raise ValueError('Incomplete revision')
            seen.add(r['revid'])
            yield (page['pageid'], page['title'], r['revid'], r['parentid'], r['timestamp'],
                   r['size'], 'minor' in r, r['comment'], slot['*'])
    if seen != set(REVISIONS):
        raise ValueError('Incomplete public API response')


if __name__ == '__main__':
    query = urlencode(dict(action='query', format='json', prop='revisions', rvslots='main',
                          rvprop='ids|content|flags|timestamp|userid|comment|size',
                          revids='|'.join(map(str, REVISIONS))))
    with urlopen('https://student.kaist.ac.kr/w/api.php?' + query, timeout=45) as response:
        data = json.load(response)
    transaction(sys.stdout, 'pid int,title text,rid int PRIMARY KEY,parent int,stamp text,bytes int,minor boolean,msg text,body text',
                list(collect(data)), """
LOCK TABLE pages IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE r record; p pages%ROWTYPE; vid int; previous int; total int := 0;
BEGIN
 IF (SELECT count(*) FROM stage)<>29 OR NOT EXISTS (SELECT FROM users WHERE id=22 AND name='Contributor 12')
 THEN RAISE EXCEPTION 'Check contributor mapping or revision count'; END IF;
 FOR r IN SELECT * FROM stage ORDER BY rid LOOP
  SELECT page.* INTO STRICT p FROM pages page JOIN mw_preview_page m ON m.target=page.id
    JOIN mw_draft_backup b ON b.id=page.id WHERE m.original=r.pid AND page.title=r.title;
  IF EXISTS(SELECT FROM mw_preview_revision v JOIN "pageHistory" h ON v.target=h.id
            WHERE v.original=r.rid AND h."pageId"=p.id) THEN CONTINUE; END IF;
  SELECT v.original INTO previous FROM "pageHistory" h
    LEFT JOIN mw_preview_revision v ON v.target=h.id WHERE h."pageId"=p.id ORDER BY h.id DESC LIMIT 1;
  IF previous IS DISTINCT FROM r.parent OR p."isPrivate" OR p.path LIKE '__trash__/%'
    OR (NOT EXISTS (SELECT FROM stage WHERE rid=r.parent)
        AND NOT EXISTS (SELECT FROM mw_live WHERE id=p.id AND baseline=md5(p.content)))
  THEN RAISE EXCEPTION 'Conflicting local edit or missing parent for %',r.rid; END IF;
  INSERT INTO "pageHistory"("pageId",path,title,hash,description,content,"contentType","editorKey","localeCode",
    "isPublished","isPrivate","authorId","createdAt","versionDate",action)
  VALUES(p.id,p.path,p.title,p.hash,p.description,p.content,p."contentType",p."editorKey",p."localeCode",
    p."isPublished",p."isPrivate",p."authorId",r.stamp,p."updatedAt",'updated') RETURNING id INTO vid;
  INSERT INTO mw_preview_revision VALUES(r.rid,vid);
  -- This snapshot already stores raw wikitext, not converted Markdown.
  INSERT INTO mw_history_backup VALUES(vid,p.content);
  INSERT INTO wiki_revision_meta(page_id,version_id,author_id,author_name,edit_message,is_minor,created_at,updated_at,byte_size,byte_diff)
  VALUES(p.id,vid,22,'Contributor 12',r.msg,r.minor,r.stamp::timestamptz,r.stamp::timestamptz,r.bytes,r.bytes-octet_length(p.content));
  UPDATE pages SET content=r.body,"authorId"=22,"updatedAt"=r.stamp WHERE id=p.id;
  total := total + 1;
 END LOOP;
 RAISE NOTICE 'Imported % edits',total;
END $$;
""")
