"""Render old public wikitext in the isolated snapshot, never in the live wiki."""
import json
import subprocess as sp
import sys
from pathlib import Path


def run(*args, data=None):
    return sp.check_output(args, input=data)


def render():
    for name in ('tags.php', 'country.php', 'live.php'):
        run('docker', 'cp', str(Path(__file__).with_name(name)), 'kai-format:/tmp/kai-qa/' + name)
    raw = run('docker', 'exec', 'kaiwiki-rehearsal', 'psql', '-XqAt', '-U', 'postgres', '-d', 'rehearsal', '-c',
              """SELECT json_build_array(r.rid,p.title,r.raw,p.pid)
                 FROM mw_rev r JOIN mw_page p USING(pid)
                 WHERE r.rid<>p.latest AND r.hidden=0 AND p.model='wikitext'
                 AND r.raw<>'' ORDER BY r.rid""")
    pages = [json.loads(line) for line in raw.split(b'\n') if line]
    lookup = {r[0]: r for r in pages}
    parser = """set -eu
    KAI_INPUT=$(mktemp)
    export KAI_INPUT
    trap 'rm -f "$KAI_INPUT"' EXIT
    cat > "$KAI_INPUT"
    echo 'require "/tmp/kai-qa/live.php";' | php -d memory_limit=768M maintenance/run.php eval"""
    for i in range(0, len(pages), 120):
        batch = pages[i:i+120]
        html = run('docker', 'exec', '-i', 'kai-format', 'sh', '-c', parser,
                   data=json.dumps([batch, {}], ensure_ascii=False).encode())
        lines = [line for line in html.split(b'\n') if line.startswith(b'[')]
        if [json.loads(x)[0] for x in lines] != [p[0] for p in batch]:
            raise ValueError('Incomplete parser output')
        cleaned = run('node', str(Path(__file__).with_name('format-html.cjs')), data=b'\n'.join(lines)+b'\n')
        for line in cleaned.split(b'\n'):
            if not line:
                continue
            rid, encoded, _ = line.decode().split('\t')
            # format-html emits PostgreSQL COPY fields. Reuse its escaping as-is.
            yield int(rid), lookup[int(rid)][3], encoded
        print(i + len(batch), '/', len(pages), file=sys.stderr, flush=True)


def supplement():
    """Public fixed revisions only. Never send private page contents to the API."""
    import time
    from urllib.request import urlopen
    ids = [4722, 4723, 4767, 17562, 17483, 17492, 17464, 17494, 17457]
    latest = {17594, 17605, 17606, 17607, 17580, 17608}
    ids.extend(r for r in range(17580, 17609) if r not in latest)
    for rid in ids:
        url = f'https://student.kaist.ac.kr/w/api.php?action=parse&oldid={rid}&prop=text&format=json&formatversion=2'
        with urlopen(url, timeout=45) as response:
            page = json.load(response)['parse']
        if page['revid'] != rid or not page['text']:
            raise ValueError(f'Missing public revision {rid}')
        data = json.dumps([rid, page['text'], 0], ensure_ascii=False).encode()
        cleaned = run('node', str(Path(__file__).with_name('format-html.cjs')), data=data)
        number, encoded, _ = cleaned.decode().rstrip('\n').split('\t')
        yield int(number), page['pageid'], encoded
        time.sleep(.4)


def write(output, records):
    with output.open('x') as f:
        f.write(r"""\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN IF current_database() NOT IN ('preview','participation') THEN RAISE EXCEPTION 'Wrong DB'; END IF; END $$;
CREATE TABLE IF NOT EXISTS mw_revision_render(
 version_id int PRIMARY KEY REFERENCES "pageHistory"(id) ON DELETE CASCADE,
 page_id int NOT NULL, html text NOT NULL);
CREATE TEMP TABLE stage(rid int PRIMARY KEY,pid int,html text);
COPY stage FROM STDIN;
""")
        total = 0
        for rid, pid, html in records:
            f.write(f'{rid}\t{pid}\t{html}\n')
            total += 1
        f.write('\\.\n')
        f.write(f"DO $$ BEGIN IF (SELECT count(*) FROM stage)<>{total} THEN RAISE EXCEPTION 'Incomplete'; END IF; END $$;\n")
        f.write(r"""
INSERT INTO mw_revision_render
 SELECT r.target,m.target,s.html FROM stage s JOIN mw_preview_revision r ON r.original=s.rid
 JOIN mw_preview_page m ON m.original=s.pid JOIN "pageHistory" h ON h.id=r.target AND h."pageId"=m.target
 WHERE EXISTS(SELECT FROM "pageHistory" n WHERE n."pageId"=h."pageId" AND n.id>h.id)
 ON CONFLICT(version_id) DO UPDATE SET html=excluded.html;
DO $$ BEGIN IF EXISTS(SELECT FROM pg_roles WHERE rolname='participant_app')
 THEN GRANT SELECT ON mw_revision_render TO participant_app; END IF; END $$;
SELECT count(*) AS rendered FROM mw_revision_render;
\if :apply
COMMIT;
\else
ROLLBACK;
\endif
""")


if __name__ == '__main__':
    if sys.argv[2:] == ['--supplement']:
        write(Path(sys.argv[1]), supplement())
    else:
        run('docker', 'exec', 'kai-format', 'mkdir', '-p', '/tmp/kai-qa')
        write(Path(sys.argv[1]), render())
