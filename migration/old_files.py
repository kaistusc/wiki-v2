"""Stage public oldimage files from the backup, never thumbnails or deleted files."""
import hashlib
import os
import re
import sys
import tarfile
import uuid
from pathlib import Path

from legacy_source import rows, transaction
from wikitext import norm


def stage(backup, directory):
    records = rows("""oi_name,oi_archive_name,oi_size,oi_sha1,oi_major_mime,oi_minor_mime,
        date_format(oi_timestamp,'%Y-%m-%dT%H:%i:%sZ'),actor_user""",
        'oldimage JOIN image ON img_name=oi_name JOIN actor ON actor_id=oi_actor WHERE oi_deleted=0')
    pending = {norm(row[1]): row for row in records}
    if len(pending) != 147 or len(records) != len(pending):
        raise ValueError('Expected 147 distinct public revisions in this backup')
    with tarfile.open(backup, 'r|gz') as archive:
        for item in archive:
            if not item.isfile() or not re.fullmatch('images/archive/[a-f0-9]/[a-f0-9]{2}/[^/]+', item.name):
                continue
            row = pending.pop(norm(Path(item.name).name), None)
            if not row:
                continue
            name, old, size, checksum, major, minor, stamp, actor = row
            uid = uuid.uuid5(uuid.NAMESPACE_URL, 'kaiwiki/archive/' + old)
            root = uuid.uuid5(uuid.NAMESPACE_URL, 'kaiwiki/image/' + name)
            ext = Path(name).suffix.lower()
            stored = str(uid) + (ext if re.fullmatch(r'\.[a-z0-9]{1,10}', ext) else '')
            digest = hashlib.sha1()
            with (directory / stored).open('xb') as f:
                src = archive.extractfile(item)
                while chunk := src.read(1048576):
                    digest.update(chunk)
                    f.write(chunk)
            if size != item.size or int(checksum, 36) != int(digest.hexdigest(), 16):
                raise ValueError('Archive mismatch: ' + old)
            yield uid, root, name, stored, size, major + '/' + minor, stamp, actor + 10 if actor else None
            if not pending:
                break
    if pending:
        raise ValueError(f'{len(pending)} missing files')


if __name__ == '__main__':
    os.umask(0o077)
    out = Path(sys.argv[2])
    files = out / 'mw'
    files.mkdir(parents=True)
    records = list(stage(sys.argv[1], files))
    with (out / 'files.sql').open('x') as f:
        transaction(f, 'id uuid PRIMARY KEY, root uuid, name text, stored text, bytes int, mime text, stamp timestamptz, author int',
                    records, """
DO $$ BEGIN
 IF (SELECT count(*) FROM stage)<>147 OR (SELECT count(DISTINCT root) FROM stage)<>98 OR
 EXISTS (SELECT FROM stage s LEFT JOIN uploads u ON u.id=s.root
 WHERE u.id IS NULL OR u.original_name<>s.name OR u.created_at<s.stamp OR u.url NOT LIKE '/uploads/mw/%')
 THEN RAISE EXCEPTION 'Missing or changed current file'; END IF;
END $$;
INSERT INTO uploads(id,original_name,stored_name,mime_type,size,path,url,created_at)
 SELECT id,name,stored,mime,bytes,'uploads/mw/'||stored,'/uploads/mw/'||stored,stamp FROM stage
 ON CONFLICT(id) DO NOTHING;
INSERT INTO wiki_file_versions(upload_id,root_id,author_id,message)
 SELECT s.id,s.root,u.id,'이전 위키 파일 판' FROM stage s LEFT JOIN users u ON u.id=s.author
 ON CONFLICT(upload_id) DO NOTHING;
DO $$ BEGIN
 IF EXISTS(SELECT FROM stage s JOIN uploads u USING(id) JOIN wiki_file_versions v ON v.upload_id=u.id
 WHERE (u.stored_name,u.size,u.created_at,v.root_id) IS DISTINCT FROM (s.stored,s.bytes,s.stamp,s.root))
 THEN RAISE EXCEPTION 'File collision'; END IF;
END $$;
SELECT count(*) AS versions,count(DISTINCT root) AS files FROM stage;""")
