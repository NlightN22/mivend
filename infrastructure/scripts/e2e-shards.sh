#!/usr/bin/env bash
# Runs the full e2e suite as $1 shards, each on a fresh stack; the caller holds the e2e lock throughout.
# E2E_SHARD_PARALLEL=N (default 1) runs N stacks at once, each on its own ports, database and auth directory (offset 10 per slot).
set -u
shards=$1
parallel=${E2E_SHARD_PARALLEL:-1}
here=$(dirname "$0")
run_shard() {
    pnpm --filter server exec ts-node --transpile-only src/__tests__/e2e-stack/run.ts \
        bash "$here/e2e-playwright.sh" "--shard=$1/$shards"
}
failed=""
if [ "$parallel" -le 1 ]; then
    for i in $(seq 1 "$shards"); do run_shard "$i" || failed="$failed $i"; done
else
    marker=$(mktemp -u /tmp/mivend-e2e-sweep.XXXXXX)
    trap 'rm -f "$marker"' EXIT
    export E2E_SWEEP_MARKER=$marker
    pids=()
    # Worker w owns slot w: shards w+1, w+1+N, ... run one after another on its ports; slot 0 sweeps and builds the template first.
    for w in $(seq 0 $((parallel - 1))); do
        (
            rc=0
            for i in $(seq $((w + 1)) "$parallel" "$shards"); do
                E2E_PORT_OFFSET=$((w * 10)) run_shard "$i" > >(sed -u "s/^/[shard $i] /") 2>&1 || { rc=1; echo "e2e shard $i failed"; }
            done
            exit $rc
        ) &
        pids+=($!)
    done
    for pid in "${pids[@]}"; do wait "$pid" || failed="$failed (a worker; see the shard lines above)"; done
fi
if [ -n "$failed" ]; then
    echo "e2e shards failed:$failed"
    exit 1
fi
