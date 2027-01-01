#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
fail() { echo "FAIL: $1"; exit 1; }
expect_has() {
    local path=$1 group=$2 got
    got=$(echo "$path" | bash "$here/e2e-map.sh" --files)
    case " $got " in *" $group "*) ;; *) fail "$path: want $group in '$got'" ;; esac
    for g in $got; do bash "$here/e2e-group.sh" dev "$g" >/dev/null || fail "$path maps to unknown group $g"; done
}
expect_has packages/plugins/commercial-policies/src/x.ts cart-totals
expect_has packages/plugins/rebate/src/x.ts manager-customers
expect_has packages/plugins/partners/src/x.ts manager-partners
expect_has packages/plugins/sales-planning/src/x.ts manager-territories
expect_has packages/plugins/territories/src/x.ts manager-territories
expect_has packages/plugins/sales-planning/src/x.ts planning-hierarchy
expect_has packages/e2e/manager/planning-hierarchy/a.spec.ts planning-hierarchy
expect_has packages/plugins/external-approvals/src/x.ts manager-orders
expect_has packages/plugins/analytics/src/x.ts manager-analytics
expect_has packages/plugins/numbering/src/x.ts smoke
expect_has packages/manager/src/pages/x.vue manager-orders
expect_has packages/e2e/manager/partners/a.spec.ts manager-partners
none=$(printf 'docs/a.md\npackages/e2e/helpers/x.ts\n' | bash "$here/e2e-map.sh" --files | tr -d ' ')
[ -z "$none" ] || fail "docs-only diff maps to '$none'"
# every plugin folder maps to at least one group
for d in "$here"/../../packages/plugins/*/; do
    n=$(basename "$d")
    [ -z "$(echo "packages/plugins/$n/src/x.ts" | bash "$here/e2e-map.sh" --files | tr -d ' ')" ] && fail "plugin $n maps to no group"
done
echo "e2e-map: ok"
