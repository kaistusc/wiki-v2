"""Transfer two review documents and their histories to a fresh local Wiki.js instance."""
import subprocess as sp
import tempfile
from pathlib import Path

def psql(container, db):
    return ['docker','exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres','-d',db]

src=psql('kaiwiki-rehearsal','rehearsal')
dst=psql('kai-preview-db','preview')
ids='(298,4259)'
with tempfile.TemporaryFile(buffering=0) as sql:
    def transfer(table, columns, expressions, condition):
        sql.write(f'COPY {table} ({columns}) FROM STDIN;\n'.encode())
        sp.run(src+['-c',f'COPY (SELECT {expressions} FROM {table} WHERE {condition}) TO STDOUT'],stdout=sql,check=True)
        sql.write(b'\\.\n')
    sql.write(b'BEGIN;\n')
    fields='email,"providerKey","isActive","isSystem","isVerified","createdAt","updatedAt","localeCode","defaultEditor"'
    transfer('users','id,name,'+fields,"id+10,'Contributor '||id,"+fields,
             f'id IN (SELECT "authorId" FROM "pageHistory" WHERE "pageId" IN {ids} UNION SELECT "authorId" FROM pages WHERE id IN {ids} UNION SELECT "creatorId" FROM pages WHERE id IN {ids})')
    fields='id,path,title,hash,description,content,"contentType","editorKey","localeCode","isPrivate","createdAt"'
    transfer('pages',fields+',"isPublished","authorId","creatorId","updatedAt",extra,toc',
             fields+',true,"authorId"+10,"creatorId"+10,"updatedAt",extra,toc',f'id IN {ids} AND NOT "isPublished"')
    fields+=',"pageId","versionDate",action'
    transfer('"pageHistory"',fields+',"isPublished","authorId"',fields+',true,"authorId"+10',f'"pageId" IN {ids}')
    fields='page_id,version_id,edit_message,is_minor,created_at,updated_at,byte_size,byte_diff'
    transfer('wiki_revision_meta',fields+',author_id,author_name',fields+",author_id+10,'Contributor '||author_id",f'page_id IN {ids}')
    for table in ['users','pages','"pageHistory"']:
        sql.write(f"SELECT setval(pg_get_serial_sequence('{table}','id'),max(id)) FROM {table};\n".encode())
    sql.write(b'COMMIT;\n')
    sql.write(Path(__file__).with_name('preview-dates.sql').read_bytes())
    sql.seek(0)
    sp.run(dst,stdin=sql,check=True)
