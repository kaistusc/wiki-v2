"""Read-only comparison of the restored MediaWiki snapshot and local preview."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path


def query(container, command, sql):
    output = subprocess.check_output(['docker', 'exec', '-i', container, *command],
                                     input=sql.encode())
    return [json.loads(line) for line in output.split(b'\n') if line]


def source(sql):
    return query('kaiwiki-source-20261222', ['sh', '-ec',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mariadb -uroot -BNr --default-character-set=utf8mb4 wiki'], sql)


def preview(sql):
    return query('kai-preview-db', ['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1',
                                    '-U', 'postgres', '-d', 'preview'], sql)


def check(label, expected, actual):
    if sorted(expected) != sorted(actual):
        sys.exit(f'{label} mismatch')
    print(label, len(actual))


folder = Path(sys.argv[1]).resolve(strict=True)
check('Rendered pages', source('SELECT JSON_ARRAY(page_id) FROM page'),
      preview('SELECT json_build_array(original) FROM mw_preview_page JOIN pages ON id=target WHERE render IS NOT NULL'))
check('Revisions', source('SELECT JSON_ARRAY(rev_id) FROM revision'),
      preview('SELECT json_build_array(original) FROM mw_preview_revision JOIN "pageHistory" ON id=target'))
links = source("""SELECT JSON_ARRAY(rd_from,page_id,convert(rd_fragment using utf8mb4))
 FROM redirect LEFT JOIN page ON page_namespace=rd_namespace AND page_title=rd_title
 AND coalesce(rd_interwiki,'')=''""")
check('Redirects', links, preview('SELECT json_build_array(src,dest,fragment) FROM mw_preview_redirect'))
print('Unresolved in source', sum(row[1] is None for row in links))
if preview('SELECT json_build_array(id) FROM mw_pending LIMIT 1'):
    sys.exit('Render queue has pending or failed entries')

expected = [(name, size, int(sha, 36)) for name, size, sha in source(
    'SELECT JSON_ARRAY(img_name,img_size,img_sha1) FROM image')]
actual = []
for name, stored, size, url in preview(
        "SELECT json_build_array(original_name,stored_name,size,url) FROM uploads WHERE url LIKE '/uploads/mw/%'"):
    if not re.fullmatch(r'[a-f0-9-]{36}(?:\.[a-z0-9]{1,10})?', stored) or url != '/uploads/mw/' + stored:
        sys.exit('Invalid upload path')
    path = folder / stored
    if path.is_symlink() or not path.is_file() or path.stat().st_size != size:
        sys.exit('Invalid upload ' + stored)
    digest = hashlib.sha1()
    with path.open('rb') as stream:
        while chunk := stream.read(1048576):
            digest.update(chunk)
    actual.append((name, size, int(digest.hexdigest(), 16)))
check('Files', expected, actual)
