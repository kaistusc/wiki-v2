"""Read only the local 2026-12-22 MediaWiki snapshot. Keep exports outside Git."""
import json
import subprocess


def rows(fields, tables):
    sql = f"START TRANSACTION READ ONLY; SELECT JSON_ARRAY({fields}) FROM {tables}; ROLLBACK;"
    data = subprocess.check_output([
        'docker', 'exec', '-i', 'kaiwiki-source-20261222', 'sh', '-ec',
        'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mariadb --default-character-set=utf8mb4 -uroot -BNr wiki'
    ], input=sql.encode())
    return [json.loads(line) for line in data.split(b'\n') if line]


def transaction(out, table, records, sql):
    from wikitext import copy_line
    out.write(r"""\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database() NOT IN ('preview','participation') THEN RAISE EXCEPTION 'Wrong DB'; END IF;
END $$;
""")
    out.write('CREATE TEMP TABLE stage(' + table + ') ON COMMIT DROP;\nCOPY stage FROM STDIN;\n')
    for row in records:
        out.write(copy_line(row) + '\n')
    out.write('\\.\n' + sql + '\n\\if :apply\nCOMMIT;\n\\else\nROLLBACK;\n\\endif\n')
