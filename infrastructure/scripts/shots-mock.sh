#!/usr/bin/env bash
# Mock-only screenshot run: the manager and storefront Vite servers of a tree on free local ports, no server, no database, no lock.
# usage: shots-mock.sh <tree> <script.mjs>... (env: SHOT_ONLY, OUT_DIR). Stops only what it started (own process groups).
set -u
HELPER="$(cd "$(dirname "$0")" && pwd)/mock-shots/mock-api.mjs" # the helper of this checkout, so a tree without it can still be shot
TREE=$(cd "${1:?usage: shots-mock.sh <tree> <script.mjs>...}" && pwd)
shift
[ "$#" -ge 1 ] || { echo "no script given"; exit 1; }
for d in packages/manager/node_modules packages/storefront/node_modules; do
  [ -d "$TREE/$d" ] || { echo "$TREE/$d missing: run pnpm install in the tree first"; exit 1; }
done
# Generated types follow the tree (gitignored), so refresh them every run.
(cd "$TREE" && pnpm --filter @mivend/manager codegen >/dev/null && pnpm --filter @mivend/storefront codegen >/dev/null 2>&1) || { echo "codegen failed"; exit 1; }
free_port() { node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'; }
MP=$(free_port); SP=$(free_port)
LOGS=$(mktemp -d)
PGIDS=()
cleanup() { for g in "${PGIDS[@]}"; do [ -n "$g" ] && kill -- "-$g" 2>/dev/null; done; rm -rf "$LOGS"; }
trap cleanup EXIT INT TERM
start() { # <package> <port> <name>; the pid file holds the pid of the exec'd leader of its own process group
  (cd "$TREE/packages/$1" && VITE_PORT=5290 VITE_API_TARGET=http://127.0.0.1:9 setsid bash -c 'echo $$ >"$0"; exec pnpm exec vite --port "$1" --host 127.0.0.1 --strictPort' "$LOGS/$3.pid" "$2" >"$LOGS/$3.log" 2>&1 &)
  for _ in $(seq 1 20); do [ -s "$LOGS/$3.pid" ] && break; sleep 0.1; done
  PGIDS+=("$(cat "$LOGS/$3.pid")")
}
start manager "$MP" manager
start storefront "$SP" storefront
for p in "$MP" "$SP"; do
  for _ in $(seq 1 60); do curl -fsS "http://127.0.0.1:$p/" >/dev/null 2>&1 && break; sleep 1; done
  curl -fsS "http://127.0.0.1:$p/" >/dev/null 2>&1 || { echo "vite on $p did not start"; tail -5 "$LOGS"/*.log; exit 1; }
done
rc=0
for s in "$@"; do
  MOCK_ONLY=1 MOCK_API_HELPER="$HELPER" REPO_DIR="$TREE" MANAGER_URL="http://127.0.0.1:$MP" STOREFRONT_URL="http://127.0.0.1:$SP" node "$s" || rc=1
done
exit $rc
