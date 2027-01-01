#!/usr/bin/env bash
# Prints the e2e groups a diff touches. Usage: e2e-map.sh [base-ref] [head-ref]; base defaults to the last-green sha.
# `e2e-map.sh --files` reads the changed paths from stdin instead of a diff (used by the shell check).
# Record a green run with: e2e-map.sh --green [sha]. Groups are rows of the docs/e2e-testing.md registry.
set -euo pipefail
JOURNAL="${E2E_GREEN_FILE:-$HOME/.mivend-e2e-last-green}"
if [ "${1:-}" = "--green" ]; then git rev-parse "${2:-HEAD}" >"$JOURNAL"; echo "last green: $(cat "$JOURNAL")"; exit 0; fi
BASE="${1:-$(cat "$JOURNAL" 2>/dev/null || echo origin/main)}"
HEAD_REF="${2:-HEAD}"
groups=""
add() { groups="$groups $*"; }
while IFS= read -r f; do
  case "$f" in
    packages/e2e/storefront/*/*) d="${f#packages/e2e/storefront/}"; add "$(grep -oE "^\| \`storefront-[a-z-]+\`.*storefront/${d%%/*}( |\`)" docs/e2e-testing.md | head -1 | grep -oE '`[^`]+`' | head -1 | tr -d '`')" ;;
    packages/e2e/manager/planning-hierarchy/*|apps/server/src/__tests__/seed-delivery/plan-approval-cli.ts) add planning-hierarchy ;;
    packages/e2e/manager/*/*) d="${f#packages/e2e/manager/}"; add "$(grep -oE "^\| \`manager-[a-z-]+\`.*manager/${d%%/*}( |\`)" docs/e2e-testing.md | head -1 | grep -oE '`[^`]+`' | head -1 | tr -d '`')" ;;
    packages/e2e/*|docs/*|*.md|.claude/*|.github/*) ;;
    packages/storefront/src/*) add smoke storefront-layout storefront-home storefront-catalog storefront-cart storefront-orders storefront-account ;;
    packages/manager/src/*) add manager-layout manager-orders manager-customers manager-settlements manager-settings manager-dashboard manager-erp-documents ;;
    packages/ui-kit/*) add smoke storefront-layout manager-layout ;;
    packages/plugins/access-control/*|packages/plugins/counterparty/*|packages/plugins/search/*|packages/plugins/staff-search/*|packages/plugins/commercial-scope/*) add visibility-storefront visibility-manager manager-customers ;;
    packages/plugins/reservation/*|packages/plugins/checkout*/*|packages/plugins/erp-order/*|packages/plugins/order-identity/*|packages/plugins/checks/*|packages/plugins/moq/*) add storefront-orders storefront-cart manager-orders manager-erp-documents ;;
    packages/plugins/settlement/*|packages/plugins/documents/*|packages/plugins/acquiring/*|packages/plugins/online-payment/*|packages/plugins/deferred-payment/*) add storefront-account storefront-documents storefront-proforma manager-settlements manager-proforma-payments ;;
    packages/plugins/price-entry/*|packages/plugins/discount*/*|packages/plugins/pricing*/*|packages/plugins/customer-pricing/*|packages/plugins/commercial-policies/*|packages/plugins/rebate/*|packages/plugins/retro-bonus/*) add cart-totals storefront-catalog storefront-cart manager-discounts manager-customers ;;
    packages/plugins/partners/*) add manager-partners manager-customers ;;
    packages/plugins/sales-planning/*|packages/plugins/territories/*|packages/plugins/commitment-tracking/*) add manager-territories manager-partners manager-team manager-dashboard planning-hierarchy ;;
    packages/plugins/external-approvals/*) add manager-orders manager-dashboard manager-settings ;;
    packages/plugins/analytics/*) add manager-analytics manager-dashboard ;;
    packages/plugins/legal-documents/*) add storefront-auth storefront-documents manager-settings ;;
    packages/plugins/acting-session/*) add manager-acting ;;
    packages/plugins/bulk-operations/*) add manager-bulk-operations ;;
    packages/plugins/sign-in-protection/*|packages/plugins/two-factor/*|packages/plugins/oidc-sign-in/*|packages/plugins/session-management/*) add storefront-auth storefront-session manager-auth ;;
    packages/plugins/popular-products/*|packages/plugins/cross-reference/*|packages/plugins/saved-views/*) add storefront-home storefront-catalog manager-catalog ;;
    packages/plugins/site-language/*|packages/plugins/notification/*) add storefront-layout manager-layout manager-settings ;;
    packages/plugins/freight-shipping/*|packages/plugins/pickup-shipping/*) add storefront-checkout-credit storefront-checkout-no-point storefront-orders ;;
    packages/plugins/*|packages/shared/*|apps/server/*) add smoke visibility-storefront visibility-manager ;;
    Makefile|package.json|pnpm-lock.yaml|infrastructure/*) add smoke ;;
  esac
done < <(if [ "$BASE" = --files ]; then cat; else git diff --name-only "$BASE" "$HEAD_REF"; fi)
printf '%s\n' $groups | { grep -v '^$' || true; } | sort -u | tr '\n' ' '; echo
