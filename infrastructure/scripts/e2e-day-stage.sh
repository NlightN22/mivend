#!/usr/bin/env bash
# Day e2e stage: the groups a diff touches plus the smoke group, on one stack. Usage: e2e-day-stage.sh [--dry-run] [base-ref] [head-ref]
# Role-display-only groups run in the night set only (docs/testing-strategy.md "E2E groups").
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../.."
dry=0
if [ "${1:-}" = --dry-run ]; then dry=1; shift; fi
NIGHT_ONLY=" ${E2E_NIGHT_ONLY_GROUPS:-visibility-storefront visibility-manager category-visibility manager-resilience} "
groups=""
for g in $(bash "$here/e2e-map.sh" "$@") smoke; do
    case "$NIGHT_ONLY" in *" $g "*) continue ;; esac
    case " $groups " in *" $g "*) continue ;; esac
    bash "$here/e2e-group.sh" dev "$g" >/dev/null
    groups="$groups $g"
done
groups=${groups# }
echo "e2e day stage groups: $groups"
[ "$dry" = 1 ] && exit 0
E2E_RUN_TIMEOUT_MIN=${E2E_RUN_TIMEOUT_MIN:-120} exec make e2e-groups G="$groups"
