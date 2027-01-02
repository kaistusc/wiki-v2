"""Rebuild split footnotes one Markdown revision at a time, guarded by the stored body."""
import json
import sys
from pathlib import Path
from legacy_source import transaction
from repair import MARK, letters, md5, split_notes
from wikitext import to_markdown, norm, page_path

EXPORT = r"""WITH versions AS (
 SELECT h.id,h."pageId",h.content,r.original,
 lag(r.original) OVER (PARTITION BY h."pageId" ORDER BY h.id) AS prior
 FROM "pageHistory" h LEFT JOIN mw_preview_revision r ON r.target=h.id)
SELECT json_build_array(original,prior,content) FROM versions v
 WHERE original IS NOT NULL AND prior IS NOT NULL AND content ~ '\[\^[0-9]+\]'
 AND NOT EXISTS (SELECT FROM mw_draft_backup b WHERE b.id=v."pageId")
 ORDER BY original;"""


def changes(saved, pages):
    # The rehearsal export includes only non-hidden source revisions.
    import subprocess
    prior = [row[1] for row in saved]
    ids = ','.join(str(int(n)) for n in prior)
    query = f"""SELECT json_build_array(rid,raw) FROM mw_rev JOIN mw_page USING(pid)
       WHERE hidden=0 AND model='wikitext' AND rid IN ({ids or 'NULL'})"""
    data = subprocess.check_output(['docker','exec','kaiwiki-rehearsal','psql','-XqAt','-U','postgres','rehearsal','-c',query])
    source = dict(json.loads(s) for s in data.split(b'\n') if s)
    used = set()
    paths = {norm(p['title']):page_path(norm(p['title']),p['id'],used)
             for p in sorted(pages,key=lambda p:p['id'])}
    for rid, prev, old in saved:
        if not source.get(prev):
            continue
        body, _ = split_notes(old)
        for mapping in (paths, {}):
            new = to_markdown(source[prev], mapping)
            if not new:
                continue
            text, notes = split_notes(new)
            if (letters(MARK.sub('',body)) != letters(MARK.sub('',text))
                    or len(MARK.findall(body)) != len(MARK.findall(text))
                    or set(MARK.findall(text)) != {key for key,_ in notes}):
                continue
            if old != new:
                yield rid, prev, md5(old), new
            break
        else:
            print('Inspect manually:', rid, file=sys.stderr)


if __name__ == '__main__':
    if sys.argv[1] == 'export':
        print(EXPORT)
    else:
        saved = [json.loads(x) for x in Path(sys.argv[1]).read_bytes().split(b'\n') if x]
        with open(sys.argv[2]) as f:
            records = list(changes(saved, json.load(f)))
        transaction(sys.stdout,'rid int PRIMARY KEY,prior int,before text,body text',records,"""
CREATE TABLE IF NOT EXISTS mw_note_backup(id int PRIMARY KEY,content text,applied text);
CREATE TEMP TABLE fixes ON COMMIT DROP AS
 SELECT h.id,h.content,s.body FROM stage s JOIN mw_preview_revision v ON v.original=s.rid
 JOIN "pageHistory" h ON h.id=v.target JOIN mw_preview_revision r ON r.original=s.prior
 WHERE md5(h.content)=s.before AND NOT EXISTS(SELECT FROM mw_draft_backup WHERE id=h."pageId")
 AND r.target=(SELECT max(n.id) FROM "pageHistory" n WHERE n."pageId"=h."pageId" AND n.id<h.id)
 AND NOT EXISTS(SELECT FROM mw_note_backup WHERE id=h.id) FOR UPDATE OF h;
INSERT INTO mw_note_backup SELECT id,content,md5(body) FROM fixes;
UPDATE "pageHistory" h SET content=f.body FROM fixes f WHERE h.id=f.id;
SELECT count(*) AS fixed FROM fixes;
""")
