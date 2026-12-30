set -euo pipefail
cd ~/kai-dev
umask 077
cp test-release/accounts/accounts.yaml test-release/markdown-core.js .
# umask 077 above; the container user (uid 1000) must be able to read it.
chmod 644 markdown-core.js
if ! grep -q '^MEMBER_PASS=' .env; then
 printf 'MEMBER_PASS=%s\nAPP_PASS=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" >> .env
fi
set -a
source .env
set +a
dc(){ docker compose -f compose.yaml -f accounts.yaml "$@"; }
dc up -d --no-deps memberdb
until dc exec -T memberdb pg_isready -h 127.0.0.1 -U postgres -d participation >/dev/null; do sleep 2; done
if [ "$(dc exec -T memberdb psql -U postgres -d participation -Atc "select count(*) from pg_tables where schemaname='public'")" = 0 ]; then
 docker compose exec -T db pg_dump -U postgres -N sandbox --no-owner --no-acl -Fc preview | dc exec -T memberdb pg_restore --single-transaction -U postgres -d participation --no-owner --no-acl
fi
dc exec -T -e APP_PASS memberdb psql -X -U postgres -d participation <test-release/accounts/init.sql
dc up -d --no-deps memberwiki
