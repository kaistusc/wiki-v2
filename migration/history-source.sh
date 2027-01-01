#!/usr/bin/env bash
# export: read original wikitext from the rehearsal DB. apply, undo: print SQL for the target DB.
set -euo pipefail
case "${1:-}:$#" in export:1|apply:2|undo:2) ;; *) echo 'Usage: bash history-source.sh export | apply FILE | undo FILE' >&2; exit 2;; esac
if [[ $1 == export ]]; then
docker exec -i kaiwiki-rehearsal psql -Xq -v ON_ERROR_STOP=1 -U postgres -d rehearsal <<'SQL'
SET client_encoding='UTF8';
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
-- Each history row stores the version BEFORE its edit, so pair it with the previous revision.
-- vid was numbered by (pid,num) in rehearse.sql, so it keeps that order.
CREATE TEMP VIEW pairs AS
SELECT rid,vid,pid,lag(rid) OVER (PARTITION BY pid ORDER BY vid) AS previous FROM mw_rev JOIN mw_version USING(rid);
DO $$ BEGIN
 IF current_database()<>'rehearsal' THEN RAISE EXCEPTION 'Rehearsal database required'; END IF;
 IF EXISTS(SELECT FROM pairs o LEFT JOIN mw_rev p ON p.rid=o.previous LEFT JOIN "pageHistory" h ON h.id=o.vid AND h."pageId"=o.pid
   WHERE h.content IS DISTINCT FROM coalesce(p.body,'')) THEN
   RAISE EXCEPTION 'History rows do not hold the previous revision';
 END IF;
 IF EXISTS(SELECT FROM mw_rev JOIN mw_page USING(pid) WHERE model='wikitext' AND hidden=0 AND raw='' AND body<>'') THEN RAISE EXCEPTION 'Original text is missing'; END IF;
END $$;
-- The last line (rid 0) holds the row count and a checksum of all rows.
COPY (
 WITH rows AS (
  SELECT o.rid,p.raw,md5(h.content) AS before FROM pairs o JOIN mw_rev p ON p.rid=o.previous JOIN "pageHistory" h ON h.id=o.vid WHERE p.hidden=0
 )
 SELECT * FROM rows
 UNION ALL SELECT 0,count(*)::text,md5(string_agg(rid||md5(raw)||before,'' ORDER BY rid)) FROM rows
) TO STDOUT;
ROLLBACK;
SQL
exit
fi
# Without its final newline, a cut file would also swallow the end-of-data mark.
[[ $(tail -n 1 "$2") == 0$'\t'* && -z $(tail -c 1 "$2") ]] || { echo 'Source file is incomplete' >&2; exit 1; }
[[ $1 == undo ]] && undo=1 || undo=0
cat <<SQL
\\set ON_ERROR_STOP on
\\set undo $undo
SET client_encoding='UTF8';
BEGIN;
CREATE TEMP TABLE source(rid int PRIMARY KEY,raw text NOT NULL,before text NOT NULL) ON COMMIT DROP;
COPY source FROM STDIN;
SQL
cat "$2"
printf '\\.\n'
cat "$(dirname "$0")/history-source.sql"
