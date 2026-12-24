set -euo pipefail
cd ~/kai-dev
umask 077
set -a
source .env
set +a
printf '%s\n' "$MEMBER_PASS" >member-db
sed -e 's/55439/55440/g;s/"preview"/"participation"/g;s/83719802/83719804/g' migration/live-worker.cjs >migration/member-worker.cjs
sed -e 's/live-worker.cjs db/member-worker.cjs member-db/' -e 's/Kai dev/Kai member/' ~/.config/systemd/user/kai-dev-render.service > ~/.config/systemd/user/kai-member-render.service
systemctl --user daemon-reload
systemctl --user enable --now kai-member-render
docker exec -i kai-dev-memberdb-1 psql -X -U postgres -d participation -v ON_ERROR_STOP=1 <<'SQL'
GRANT SELECT(email,"isVerified","tfaIsActive","localeCode",timezone,"defaultEditor") ON users TO participant_app;
GRANT REFERENCES ON pages,users,uploads,groups TO participant_app;
BEGIN;
SET ROLE participant_app;
SELECT register_participant('preflight',encode(gen_random_bytes(20),'hex'));
ROLLBACK;
SQL
