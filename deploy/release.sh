#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$HOME/kai-dev"
d="$PWD/delivery"
exec 9>"$d/lock"
flock -n 9
target=${1:?commit or rollback}
old=$(cat "$d/status/current")
repo=https://github.com/kaistusc/wiki-v2.git
base=(docker compose -f compose.yaml -f accounts.yaml -f delivery/gate.yaml)
compose() {
  if [[ "$1" == legacy ]]; then
    shift
    "${base[@]}" "$@"
  else
    local rev="$1"
    shift
    KAI_RELEASE="$rev" "${base[@]}" -f delivery/reader.yaml "$@"
  fi
}
activate() {
  compose "$1" up -d --no-deps --force-recreate --wait --wait-timeout 70 -t 4 reader
}
state() {
  printf '%s\n' "$2" >"$d/status/$1.new"
  mv "$d/status/$1.new" "$d/status/$1"
}
candidate=
switched=no
work=$(mktemp -d "$d/build.XXXXXXXX")
finish() {
  local rc=$?
  trap - EXIT
  if [[ "$switched" == yes ]]; then
    echo "Restoring $old" >&2
    activate "$old" || echo "Rollback failed; check reader" >&2
  fi
  if [[ -n "$candidate" ]]; then docker rm -f "$candidate" >/dev/null || true; fi
  if [[ "$work" == "$d"/build.* ]]; then rm -rf -- "$work"; fi
  exit "$rc"
}
trap finish EXIT
trap 'exit 1' TERM INT
if [[ "$target" == rollback ]]; then
  target=$(cat "$d/status/previous")
  touch "$d/paused"
  [[ "$target" == legacy || "$target" =~ ^[0-9a-f]{40}$ ]]
else
  [[ "$target" =~ ^[0-9a-f]{40}$ ]]
  git -C "$d/source.git" fetch --depth=1 "$repo" refs/heads/dev
  [[ $(git -C "$d/source.git" rev-parse FETCH_HEAD) == "$target" ]]
  git -C "$d/source.git" archive "$target:frontend" app components lib public tests types global.d.ts next.config.ts package.json pnpm-lock.yaml postcss.config.mjs tsconfig.json unit.cjs ':!public/uploads' | tar -xf - -C "$work"
  if find "$work" -type l | grep .; then exit 1; fi
  docker build --progress plain -f "$d/Dockerfile" -t "kai-dev-ui:$target" "$work"
  candidate=$(compose "$target" run --no-deps --detach -T reader)
  for i in {1..30}; do
    [[ $(docker inspect --format '{{.State.Health.Status}}' "$candidate") == healthy ]] && break
    sleep 2
  done
  docker exec "$candidate" node -e '
    (async()=>{
      const hit=path=>fetch("http://127.0.0.1:3000/dev"+path,{signal:AbortSignal.timeout(20000)});
      if(await (await hit("/api/build")).text()!==process.env.KAI_RELEASE) throw Error("revision");
      for(const path of ["","/docs/allpages","/api/wiki/auth/session"]){
        const r=await hit(path);const body=await r.text();
        if(!r.ok || body.includes("NEXT_HTTP_ERROR_FALLBACK") || (path.includes("session") ? JSON.parse(body).loggedIn!==false : !body.includes("/dev/_next/")))throw Error(path);
      }
    })()'
  docker rm -f "$candidate" >/dev/null
  candidate=
  [[ $(git ls-remote "$repo" refs/heads/dev | cut -f1) == "$target" ]]
  [[ ! -f "$d/paused" ]]
fi
switched=yes
activate "$target"
for i in {1..10}; do
  if docker exec kai-dev-gate-1 node -e '
    (async()=>{
      const r=await fetch("http://reader:3000/dev",{signal:AbortSignal.timeout(10000)});
      if(!r.ok || !(await r.text()).includes("/dev/_next/"))throw Error("home");
    })()' && [[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' https://student.kaist.ac.kr/dev) == 401 ]]; then
    state previous "$old"
    state current "$target"
    switched=no
    echo "Published $target"
    exit 0
  fi
  sleep 2
done
exit 1
