#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/kai-dev"
if ! grep -q '^EDITOR_PASS=' .env; then
  export EDITOR_PASS=$(openssl rand -hex 32)
  docker compose exec -T -e EDITOR_PASS db psql -X -U postgres -d preview < sandbox.sql
  printf 'EDITOR_PASS=%s\n' "$EDITOR_PASS" >> .env
  printf '%s\n' "$EDITOR_PASS" > sandbox-db
fi
sed -e 's/83719802/83719803/' -e 's/user: "postgres"/user: "kai_tester"/' -e 's/kai_format/kai_sandbox/g' -e 's/SELECT title,path FROM pages/SELECT title,path FROM pages WHERE path NOT LIKE '\''__trash__\/%'\''/' migration/live-worker.cjs > migration/sandbox-worker.cjs
sed -e 's/live-worker.cjs db/sandbox-worker.cjs sandbox-db/' -e 's/Kai dev/Kai sandbox/' ~/.config/systemd/user/kai-dev-render.service > ~/.config/systemd/user/kai-sandbox-render.service
systemctl --user daemon-reload
systemctl --user enable --now kai-sandbox-render
