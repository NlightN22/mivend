#!/usr/bin/env bash
# One Playwright run on the current e2e stack in two passes: @read-only tests on E2E_PARALLEL_WORKERS workers, the rest on one.
set -u
export E2E_PICKER_SEED=${E2E_PICKER_SEED:-$(bash "$(dirname "$0")/e2e-picker-seed.sh" "$@")}
workers=${E2E_PARALLEL_WORKERS:-3}
total=$(pnpm --filter @mivend/e2e test "$@" --list 2>/dev/null | sed -n 's/^Total: \([0-9]*\) test.*/\1/p')
[ "${total:-0}" -gt 0 ] || { echo "e2e: no test matches: $*" >&2; exit 1; }
json=${PLAYWRIGHT_JSON_OUTPUT_NAME:-}
# A parallel night shard (E2E_PORT_OFFSET > 0) keeps its own report and result directories.
slot=${E2E_PORT_OFFSET:+-p$E2E_PORT_OFFSET}
[ "${E2E_PORT_OFFSET:-0}" = 0 ] && slot=
# A caller's own --grep (the smoke group) is combined with @read-only, not replaced by it.
args=("$@")
user_grep=
for i in "${!args[@]}"; do
    if [ "${args[$i]}" = --grep ]; then user_grep=${args[$((i + 1))]}; unset 'args[i]' 'args[i+1]'; fi
done
read_only_grep=@read-only
[ -n "$user_grep" ] && read_only_grep="(?=.*$user_grep)(?=.*@read-only)"
status=0
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report/read-only$slot PLAYWRIGHT_JSON_OUTPUT_NAME=${json:+read-only-$json} \
    pnpm --filter @mivend/e2e test "${args[@]}" --grep "$read_only_grep" --workers="$workers" --output=test-results-read-only$slot \
    --pass-with-no-tests || status=1
PLAYWRIGHT_HTML_OUTPUT_DIR=playwright-report$slot \
    pnpm --filter @mivend/e2e test "${args[@]}" ${user_grep:+--grep "$user_grep"} --grep-invert @read-only --workers=1 \
    --output=test-results$slot --pass-with-no-tests || status=1
exit $status
