---
name: contract-drift
description: Use when `make check-service-contracts` (or check-event-contracts) reports DRIFT, or a service announces a release. The drift is handed to a session at once, never fixed or parked by the release owner.
---

# Contract drift: hand it over at once

Owner rule (2026-12-04): a drift is given to a session for the fix immediately, in the same step it is found.

## Steps

1. Run the check with the prod sources: `SEARCH_SERVICE_URL`, `WORK_CONTRACT_URL` (`<work base>/api/v1/contract`), `ANALYTICS_CONTRACTS_REPO` (see `docs/environments.md`, "Contract drift"). `UNCHECKED` is never a pass: find the URL and rerun.
2. For each `DRIFT` line, read the service changelog or the tag diff (`gh api repos/<repo>/compare/<pinned>...<observed>`). Note: kind (additive, docs, breaking), which fields, which mivend consumer is touched.
3. Send it to a session right away with `SendMessage`: the author of the consumer code if known, otherwise any idle session (`ListAgents`). The message holds: service, pinned and observed values, the changelog lines, the consumers to adapt, the pin file (`infrastructure/service-contracts.json`) and the rule that the adapt and the pin update go in one commit through audit.
4. Do not fix the code yourself and do not bump the pin yourself, even for a docs-only tag. A change that needs no adapt is still pinned by that session, in its commit.
5. Tell the owner in the report: which service drifted, to which session it went. The release does not wait unless the drift is breaking for something shipped in it; then ask the owner directly.
6. After the fix is signed by audit it joins the open package like any other signed change.
