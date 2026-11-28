# External approvals

An over-limit order is approved through an external approvals service. Mivend computes the facts and
keeps every hard limit; the service decides who approves. Checkout never calls the service.

## Request flow (stage 1: `credit.limit-exceeded`)

1. Placement stores `payment.metadata.public.creditLimitExceeded = true` and route `manager-confirmation`.
2. After `OrderPlacedEvent` (central only) `ExternalApprovalRequestService.ensureRequested` runs under the
   `order-approval:<orderId>` lock. It writes one `external_approval_request` row (status `queued`, the exact
   request body, `bodyHash`, a stable `idempotencyKey`, a `number` from the `external-approval` sequence) and sets
   the order `approvalState` to `AWAITING_APPROVAL`. No HTTP happens here.
3. No request is made for a customer without a credit limit (prepayment) or without an assigned manager
   (`Counterparty.managerErpId`). A sweep every 5 minutes queues requests for over-limit orders that have none.
4. A worker task (every 15 s, central only) claims due rows (`FOR UPDATE SKIP LOCKED`, lease in `nextRetryAt`),
   sends `POST /api/v1/approvals` outside any transaction, then records the result in a second short transaction.

Versions: `(orderUuid, approvalType, version)` is unique. A changed body (different `bodyHash`) gets version
max+1; the same hash is a no-op. The body is stored, so every retry is byte-identical under the same
`Idempotency-Key`.

## Body facts

`currentDebt` = counterparty credit balance + Mivend's own unconfirmed credit orders (the sum the credit limit check
uses). `overdueDays` = oldest overdue document age from the settlement overdue summary, 0 when none.
The initiator and `participants.manager` are the counterparty's assigned manager. `documentUrl` is
`<MANAGER_PUBLIC_URL>/orders/<order code>` and is omitted unless https. Amounts are decimals in the order currency.

## Responses and retry

| Response                            | Row status     | Order `approvalState`                       |
| ----------------------------------- | -------------- | ------------------------------------------- |
| 201 `in-progress`, 200 replay       | `accepted`     | stays `AWAITING_APPROVAL`                   |
| 201 `not-required`                  | `not-required` | back to `NOT_REQUIRED`                      |
| 400, 409, other 4xx                 | `failed`       | `NEEDS_MANAGER_DECISION` with a reason      |
| 5xx, 401/408/425/429, timeout, network, not configured | `queued` again | unchanged until the budget is spent, then as `failed` |

Backoff 30 s doubling up to 15 min with 20% jitter; the wall-clock budget is 24 h. A 401 refreshes the token once.

## Configuration (central only)

`EXTERNAL_APPROVALS_BASE_URL`, `EXTERNAL_APPROVALS_TOKEN_URL`, `EXTERNAL_APPROVALS_CLIENT_ID`,
`EXTERNAL_APPROVALS_CLIENT_SECRET_FILE` (or `EXTERNAL_APPROVALS_CLIENT_SECRET`), `EXTERNAL_APPROVALS_SOURCE_ID`
(default `mivend`; must equal the issued client id). The token comes from OAuth2 client credentials. Secrets are
never logged or stored in `lastError`. There is no on/off switch: missing configuration makes the send attempt fail
with a "not configured" error that is retried and visible on the row.

The request side is tested against neutral schema copies in `packages/plugins/external-approvals/src/__tests__/fixtures`,
maintained by hand from the published contract.
