#!/usr/bin/env bash
# Run on the source Docker host. Online rehearsal, not an atomic cutover.
set -euo pipefail
umask 077
mode=${1:-inspect}
case "$mode" in inspect|check|backup) ;; *) echo 'Usage: bash backup-mediawiki.sh [inspect|check|backup] [db-user]' >&2; exit 2;; esac
dump_database() {
  printf '%s\n' "$password" | docker exec -i wiki-db-1 sh -ec '
    user=$1
    shift
    if [ -n "$user" ]; then
      IFS= read -r MYSQL_PWD
    else
      user=${MARIADB_USER:-${MYSQL_USER:-}}
      file=${MARIADB_PASSWORD_FILE:-${MYSQL_PASSWORD_FILE:-}}
      if [ -n "$file" ]; then
        MYSQL_PWD=$(cat "$file")
      else
        MYSQL_PWD=${MARIADB_PASSWORD:-${MYSQL_PASSWORD:-}}
      fi
    fi
    if [ -z "$user" ] || [ -z "$MYSQL_PWD" ]; then
      echo "No configured DB account. Run check with a DB username as second argument." >&2
      exit 2
    fi
    export MYSQL_PWD
    exec mariadb-dump --user="$user" --single-transaction --quick --skip-lock-tables \
      --hex-blob --routines --events --triggers "$@" wiki
  ' sh "$db_user" "$@"
}
report() {
  local query
  while IFS= read -r -d ';' query; do
    docker exec wiki-wiki-1 php maintenance/run.php sql --query "$query" --json || return 1
  done <<'SQL'
SELECT VERSION() AS db_version;
SELECT ENGINE, COUNT(*) AS tables_count, ROUND(SUM(data_length+index_length)/1048576,1) AS MiB
FROM information_schema.tables WHERE table_schema='wiki' GROUP BY ENGINE;
SELECT page_namespace, page_content_model, COUNT(*) AS pages FROM page GROUP BY 1,2 ORDER BY 1,2;
SELECT (SELECT COUNT(*) FROM user) AS accounts,
 (SELECT COUNT(*) FROM actor WHERE actor_user IS NULL) AS unlinked_actors,
 (SELECT COUNT(*) FROM revision) AS revisions,
 (SELECT COUNT(*) FROM revision WHERE rev_deleted<>0) AS restricted_revisions,
 (SELECT COUNT(*) FROM archive) AS archived_revisions,
 (SELECT COUNT(*) FROM image) AS files,
 (SELECT COUNT(*) FROM oldimage) AS old_files,
 (SELECT COUNT(*) FROM filearchive) AS deleted_files;
SELECT table_name FROM information_schema.tables WHERE table_schema='wiki'
AND table_name REGEXP '^(flow_|securepoll_|oathauth_|cu_)' ORDER BY 1;
SQL
}
if [[ $mode == inspect ]]; then report; exit; fi
db_user=${2:-}
password=''
if [[ -n "$db_user" ]]; then
  read -r -s -p 'MariaDB password: ' password </dev/tty
  printf '\n' >&2
  [[ -n "$password" ]] || exit 2
  echo 'Checking supplied DB account'
else
  echo 'Checking wiki-db-1 application account (MARIADB_USER or MYSQL_USER)'
fi
dump_database --no-data | awk '
/^CREATE TABLE `page`/ {p=1}
/^CREATE TABLE `revision`/ {r=1}
/^CREATE TABLE `user`/ {u=1}
END {if (!(p && r && u)) {print "Schema check failed" > "/dev/stderr"; exit 1}}'
echo 'Schema check passed'
if [[ $mode == check ]]; then exit 0; fi
out=$(mktemp -d "${BACKUP_ROOT:-/srv/wiki}/migration-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
echo "Backup directory: $out"
cd "$out"
trap 'echo "Incomplete backup: $out" >&2' ERR
report > before.jsonl
docker exec wiki-wiki-1 cat /var/www/html/LocalSettings.php > LocalSettings.php
test -s LocalSettings.php
echo 'Exporting wiki database'
dump_database | gzip -1 > wiki.sql.gz
gzip -dc wiki.sql.gz | awk '
/^INSERT INTO `user` / {u=1}
/^INSERT INTO `page` / {p=1}
/^INSERT INTO `revision` / {r=1}
/^-- Dump completed on / {done=1}
END {exit !(u && p && r && done)}'
echo 'Archiving images including deleted files and thumbnails'
docker exec wiki-wiki-1 tar -C /var/www/html -cf - images | gzip -1 > images.tar.gz
tar -tzf images.tar.gz | awk '/^images\/.+/ {found=1} END {exit !found}'
echo 'Exporting revision XML'
docker exec wiki-wiki-1 php maintenance/run.php dumpBackup --full | gzip -1 > pages.xml.gz
python3 - <<'PY'
import gzip, xml.parsers.expat
parser = xml.parsers.expat.ParserCreate()
counts = dict(page=0, revision=0)
def start(name, attrs):
    if name in counts:
        counts[name] += 1
parser.StartElementHandler = start
with gzip.open('pages.xml.gz') as stream:
    parser.ParseFile(stream)
print('XML', counts)
if not all(counts.values()):
    raise SystemExit('Missing XML pages or revisions')
PY
report > after.jsonl
if ! cmp -s before.jsonl after.jsonl; then echo 'Review differences between before.jsonl and after.jsonl'; fi
sha256sum *.gz LocalSettings.php *.jsonl > SHA256SUMS
sha256sum -c SHA256SUMS
touch COMPLETE
echo "Completed: $out"
