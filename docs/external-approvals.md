# External approvals

An over-limit order is approved through an external approvals service. Mivend computes the facts and
keeps every hard limit; the service decides who approves. Checkout never calls the service.

## Request flow (stage 1: `credit.limit-exceeded`)

1. Placement stores `payment.metadata.public.creditLimitExceeded = true` and route `manager-confirmation`.
2. After `OrderPlacedEvent` (central only) `ExternalApprovalRequestService.ensureRequested` runs under the
   `order-approval:<orderId>` lock. It writes one `external_approval_request` row (status `queued`, the exact
   request body, `bodyHash`, a stable `idempotencyKey`, a `number` from the `external-approval` sequence) and sets
   the order `approvalState` to `AWAITING_APPROVAL`. No HTTP happens here.
3. A customer with no credit limit gets a request only through the staff action (see Prepayment below); no request is
   made without an assigned manager (`Counterparty.managerErpId`), the order is held instead. A sweep every 5 minutes queues requests for over-limit orders that have none.
4. One worker task `external-approvals-senders` (every 15 s, central only) first runs a single probe query over every sender table (`sender-tick/due-sources.ts`, a superset of what the senders claim) and does nothing when no row is due; otherwise every sender group runs side by side and a failed group does not stop the others (the task then fails). It claims due rows (`FOR UPDATE SKIP LOCKED`, lease in `nextRetryAt`),
   sends `POST /api/v1/approvals` outside any transaction, then records the result in a second short transaction.

Versions: `(orderUuid, approvalType, version)` is unique. A changed body (different `bodyHash`) gets version
max+1; the same hash is a no-op. The body is stored, so every retry is byte-identical under the same
`Idempotency-Key`.

## Credit control: amount and term (#449)

The credit control has two independent parts that share one request kind, `credit.limit-exceeded`, and one request per
order: the **amount** (debt + the new order over the credit limit) and the **term** (any overdue debt, `overdueDays >= 1`).
Mivend sends a request when either fires and nothing when neither does; it filters nothing by days or amounts, every
threshold, level and approver lives in the approvals service. Only a limit-controlled customer (credit limit and payment
delay days, `isLimitControlled`) and a non-card form are judged; no limit or no delay is a prepayment customer, and a
card pays its own way, both unchanged. Placement stores the public flags `creditLimitExceeded` (amount) and
`creditOverdue` (term) and the route `manager-confirmation` when either holds; the credit facts, guard, sweep, edit
re-evaluation and reservation soft hold treat both flags alike.

`credit` gains optional fields (draft contract of the approvals service): `triggers` (non-empty, `limit-exceeded` when
debt + order > limit, `overdue` when `overdueDays >= 1`, derived from the numbers sent in `credit-triggers.ts`, the
service rejects a mismatch with 400), `overdueAmount` (the overdue sum of the request currency) and `overdueDocuments`
(1..100 of `{number, date, dueDate, daysOverdue >= 1, amount > 0}`, oldest first, from the settlement plugin). The list is
sent only when it is complete and adds up to `overdueAmount` within one kopeck; with more than 100 documents, another
currency or a mismatch only `overdueAmount` goes. A prepayment request keeps its shape and sends no triggers; its overdue picture is not loaded, so days go out as 0 and the route is unchanged. Overdue days are
sent only with an overdue amount above 0 (the amount is capped by the debt). The body is
built in `credit-request-body.ts`; the result event may carry `payload.creditTriggers`, which is not read.

`OverdueDaysAdapter` (plugin-deferred-payment) is the one place that decides what overdue is (days, amount, documents).

Binding: an approval releases the send only while its request is the latest, not withdrawn, `credit.orderAmount` equals
the order's current total and every control that fires now was already firing in the approved body (triggers derived
from the stored numbers); fewer controls are covered. The overdue days and amount are not compared (they grow daily):
a worse picture within the same controls does not re-ask, a new control or a changed total does. The owner accepted this: an approval covers the set of controls, not their size, so an order approved at a few overdue days can still go out after the overdue has grown into a higher level. The sweep also
re-requests an approved order that is still waiting for the ERP and no longer fits its approval (new version).
A term-only order whose debt was paid before the send has nothing to approve and is not held.

Contract 2.0.0 requirements met by every body: `credit.limit-exceeded` always sends `credit.overdueAmount` (0 when nothing
is overdue, never above `currentDebt`), a non-empty `counterparty.name` (legal name, else short name, else the ERP id) and
`documentNumber` (the order code, clipped to 100); `price.below-floor` lines carry `productName` and `discountPercent`
(from the line's reference price, never below 0, 0 when the reference is unknown); `territory.transfer` carries
`counterpartiesCount` equal to the list size. The floor request reads the order once more (reference price via `LineDiscountService`); that runs in the order-placed subscriber and the ERP-submit guard, not in the checkout request. A body with an empty name or order number is not thrown on: it fails the schema at send time and ends as a `rejected-body` request. `discountLimitPercent` is never sent. `discount.above-limit` lines have no
product name field in the published contract, so none is sent. The request schema pins the released contract (see `x-source-contract`, now 7.1.0, commit ddb3942; 7.1.0 adds the action task `exchange.stuck-row`, sent without assignee or department (see "Stuck exchange rows task"); 7.0.0 makes `links[{kind,url}]` mandatory per request kind (counterparty, contract, partner, trading-point, document; `documentUrl` counts as a document and `counterparty.url` as a counterparty, never sent twice), built by `requestLinks`/`linksField` in `request-links.ts` from the manager public URL, a close needs none, a grant names the document only; 6.48.0 adds the metric `commitment-fulfilment` of `rebate.agreement`, sent (`docs/rebate.md`); 6.47.0 adds the kind `trading-point.change`, not sent by this schema; 6.46.0 makes `previousExitDate` of `rebate.participation` optional (absent means the first joining, sent for a client's first application); 6.45.0 adds the metric `volume` of `rebate.agreement` and `rebate.program`, the `achievedVolumeKg` of `rebate.settlement`, the goal kinds `commitment` and `agreed` of `rebate.program` and the kind `rebate.participation` (rejoining a programme), all sent (`docs/rebate.md`); 6.43.0 adds manual reassignment and 6.44.0 the contract term tasks, neither consumed; 6.42.0 adds file attachments of an approval (additive, mivend sends nothing for it); 6.41.0 adds `planKind`, the `distribution-positions` total and the distribution composition of a sales plan and its cancellation, sent by distribution plans (`docs/sales-planning-distribution-plan.md`); 6.40.0 adds the plan scope kind `company` (sales plan and its cancellation), sent by company financial plans; 6.39.0 adds the optional `counterpartyLines[]` and `contractLines[]` of `partner.credit-change`, sent by the three-level partner credit change; 6.37.0 adds the growth terms of `rebateAgreement` (`growth.basePeriod`, `baseFixedAfterPeriod`, `minimumBase`, the ladder `stepsPercent`, `judgedPerInterval`) and the optional `baseFigure` of `rebate.settlement`, both sent by the growth filings (see "Growth rebates"); 6.36.0 adds the kind `rebate.overlap`, sent by the overlap filing (`docs/rebate-overlap.md`); 6.35.0 adds the action task `partner.no-counterparties`, sent without assignee or department; 6.34.0 adds the optional `rebateAgreement.approverFacts` (`agreementNumber`, `belowFloorAllowed`, `plannedEffect`, `hasCommitments`) and the optional `floorBreakdown` and `appliedDiscounts` of the `price.below-floor` lines and of `discountGrant` (Work only stores them); 6.33.0 adds the optional `discountGrant.facts` (`concessionEstimate`, `brandIds`, `categoryIds`, `scopeSize`; Work only stores them), not sent yet; 6.32.0 adds the optional `kind` (regular or recovery, absent = regular) and `linkedSettlementNumber` of `rebate.settlement`, not sent, a recovery has a negative total; 6.31.0 adds the `assortment` metric of `rebate.agreement` and `rebate.program` and the optional `assortment` result of `rebate.settlement`, not sent; 6.30.0 adds the optional `recipient` of `rebate.agreement` and `rebate.settlement`, sent by both, and the growth terms (sent since 6.37.0); 6.29.0 changes only the route of `rebate.settlement` (head of sales, chief accountant, above the limit also security and the general director), body and results unchanged; 6.28.0 adds the kind rebate.settlement, sent by the settlement submission (`docs/rebate.md`); 6.26.0 adds notification reads, not consumed; 6.27.0 adds the rebate conditions in words, the counterparty scope and the commitment target, sent by the rebate filings (the commitment target is the partner commitment target copied into the filed version, `docs/rebate.md` "Goal"; no contract change); 5.3.0 to 6.2.0 only add human tasks (with subtasks), their rights, authorship and observers, team and continuity reads, the work_item read model, ops reconciliation endpoints, display-label scopes, directory pickers, batches and optional inbox fields, read-only display numbers (AP-/TK-/AT-yymmdd-XXXX, never a key) documented 409/503 answers, the task list limits (6.0.0: offset beyond 1000 is 400, total capped at 10000, cursors) and the task creation form directory endpoints (6.1.0) and manager visibility of finished human tasks (6.2.0), none of which mivend consumes (it only calls POST /api/v1/approvals, /action-tasks and the cancel endpoint); 5.5.0 adds the kind slice-set.approval; 6.3.0 adds the display numbers GR/BT/AL; 6.4.0 adds the kind contract.credit-change, sent by the contract limit change; 6.5.0 adds the key read GET /api/v1/integration/tasks, used by the dashboard approvals block; 6.6.0 adds return accounting fields on human tasks, 6.7.0 the comment feed of human tasks, neither consumed; 6.8.0 only adds a reconciliation counter description, 6.9.0 the task copy of human tasks (copy-draft read, createdFromId on human task creation, card copy links), not consumed; 6.10.0 only extends the ops alert type list, 6.11.0 adds task file attachments and an attachments field on feed comments, not consumed, 6.12.0 adds the retention flag purged on attachments and an ops alert kind, not consumed; 6.13.0 adds the action task kind contract.commitment-decision, sent for an unreachable contract commitment (`docs/contract-commitment-tracking.md`), 6.14.0 cursor paging and search of the task chat and its files, 6.15.0 chat read receipts, 6.16.0 viewed-by panels of cards, 6.17.0 the task history feed, none consumed; 6.18.0 adds the kind partner.credit-change, sent by the partner credit change; 6.19.0 adds the kind rebate.agreement, sent by the rebate agreement filing (`docs/rebate.md`); 6.20.0 adds the documentKind of price.below-floor, not consumed; 6.21.0 adds the action task kind partner.followup, sent for a manager record with a next-action date (`docs/partner-lifecycle.md`); 6.22.0 adds the optional page links of `partner.credit-change` and `contract.credit-change`, sent by both; 6.23.0 adds team and task-batch read filters and a returned flag, not consumed; 6.24.0 adds the kind rebate.program, sent by the mass rebate programme filing (`docs/rebate.md`); 6.25.0 adds the markup, benefit kind, fixed price and unmet consequence fields of `discount.grant`; 6.4.1 changes its routing and answers only: ceilings on the resulting figures, level 1 not-required for a change that grows no limit, level 2 the client manager). It lists only the kinds mivend sends or is about to send; `reservation.extension` follows 3.0.0 (`totalDays` required, no sender yet) and `sales-plan.cancellation` follows 2.5.0.

A 409 stays terminal: a lock timeout (retryable) cannot be told from an idempotency conflict until Work ships a stable error code; 5xx, including 503 Retry-After, is retried.

## Body facts

`currentDebt` = counterparty credit balance + Mivend's own unconfirmed credit orders (the sum the credit limit check
uses); when the partner limit decides the order, `credit.limit` is the partner limit and `currentDebt` the partner's summed exposure (open unconfirmed orders included). `overdueDays` = oldest overdue document age from the settlement overdue summary, 0 when none; `overdueAmount` and
`overdueDocuments` come from the same adapter.
The initiator and `participants.manager` are the counterparty's assigned manager. `documentUrl` is
`<MANAGER_PUBLIC_URL>/orders/<order code>` and is omitted unless https. Amounts are decimals in the order currency.

## Responses and retry

| Response                            | Row status     | Order `approvalState`                       |
| ----------------------------------- | -------------- | ------------------------------------------- |
| 201 `in-progress`, 200 replay       | `accepted`     | stays `AWAITING_APPROVAL`                   |
| 201 `not-required`                  | `not-required` | back to `NOT_REQUIRED`                      |
| 400, 403, 409, other 4xx            | `failed`       | `NEEDS_MANAGER_DECISION` with a reason      |
| 5xx, 401, 408/425/429, timeout, network | `queued` again | unchanged until the budget is spent, then as `failed` |

Backoff 30 s doubling up to 15 min with 20% jitter; the wall-clock budget is 24 h. A 401 means a wrong or missing API key: it is retried (visible as `HTTP 401`) until the key is fixed; a 403 (wrong source or a path the key does not open) is terminal.

## Configuration (central only)

`EXTERNAL_APPROVALS_LINK_BASE_URL` (optional, https; the base of the page links in a request, defaults to `MANAGER_PUBLIC_URL`; a request body needs https links, so a contour whose manager URL is http sets it),
`EXTERNAL_APPROVALS_BASE_URL` (https; plain http only for loopback hosts on a local stand),
`EXTERNAL_APPROVALS_API_KEY_FILE` (container path, preferred) or `EXTERNAL_APPROVALS_API_KEY`, and
`EXTERNAL_APPROVALS_SOURCE_ID` (default `mivend`; the key speaks only for that source). Requests carry the key in
`X-Api-Key` and `Idempotency-Key`; there is no token exchange. The key file is read at every attempt, so a rotated key
is picked up at the next attempt without a restart. The key is never logged or stored in `lastError`. The API key and all
`EXTERNAL_APPROVALS_*` settings (REST base URL, key file, source id, Kafka brokers, topic, group and credentials) are a mandatory deploy
prerequisite. A deploy without them leaves over-limit orders in `AWAITING_APPROVAL` for 24 h of retries and then in
`NEEDS_MANAGER_DECISION`; there is no on/off switch and no degraded mode.

The change journal records the request row (the decision); the attempt history lives in the row itself (status
transitions are written by SQL and are not journaled).

The request side is tested against neutral schema copies in `packages/plugins/external-approvals/src/__tests__/fixtures`,
maintained by hand from the published contract. Each fixture carries an `x-source-contract` header (file name and
sha256 of the published file it was derived from); a unit test fails when the header or the hash format is missing.
Updating the contract means re-deriving the fixtures and recomputing the hash by hand (CI cannot read the published
files). The `price.below-floor` fixture follows the final contract (`floorPrice` optional, `reason` enum, a `no-floor` line
forbids `floorPrice`); its hash is the sha256 of the published file `contracts/openapi/work-api.v1.yaml` at the deployed
commit. Re-hash it when the published file changes.

## Dashboard tasks of the signed-in user (server to server)

The manager dashboard block "approvals where I am approver" is read by `myWorkTasks(scope, state, q, cursor, size)` in
the admin API. The server calls `GET <EXTERNAL_APPROVALS_BASE_URL>/api/v1/integration/tasks` with the same `X-Api-Key` as the
requests above; the browser never talks to the approvals service and no user token is kept (the provider access and
refresh tokens of the first design were removed). The only person parameter is `employeeId`, the 1C employee id of the
signed-in administrator (`customFields.erpId`, read on the server); the query has no person argument, and an
administrator without an id (the superadmin) gets an empty list without a call. `source` is bound to the key by the
service. Contract: the body is the one of `GET /api/v1/tasks`; an employee Work does not know as a current one (unknown, dismissed, inactive, a group) answers 404, which the dashboard shows as an empty list, not an error; 429 carries Retry-After.
Answers: 401/403 (key missing or refused), 429 (rate limit) and any other status fail the query with a generic error
(the dashboard shows its failed-section state); an unset base URL or key answers `available: false` and the portal hides the
block. The card link is built on the server from the approval id and the base URL. The service logs every read with
the key and the employee id.

## Request contract table

Every request body is checked before sending against `packages/plugins/external-approvals/src/request-contract/approval-request.schema.json` (JSON Schema, one entry per kind) plus the cross-field rules in `request-cross-rules.ts`. The schema header carries the source file and its sha256; when the published contract changes, update the schema and the cross rules together and recompute the hash. A body that breaks the table is not sent: it ends as a failed request with `failureKind = rejected-body` and the reasons, stored with `httpStatus` 400 although no HTTP call was made.

## Result consumer (central worker only)

The service publishes each final result to a result topic as plain JSON (UTF-8, no schema registry); the message key is
the `approvalId`, so results of one approval arrive in order. Mivend consumes it from the worker process with its own
`kafkajs` consumer (separate from the ERP integration consumer: different broker and format). The notifications topic is
not consumed, so Work's `approval.reassigned` and `action-task.reassigned` (4.0.0; 5.1.0 adds the trigger `escalation`) never reach Mivend.

Envelope: `eventId`, `eventType` (`approval.completed`, `approval.returned` or `approval.cancelled`),
`schemaVersion` (1), `occurredAt`, `producer` (not validated), `correlationId`, `causationId` (the request
`Idempotency-Key`), `entityId` (the order `uuid`), `entityVersion` and `payload` (`approvalId`, `requestId`, `outcome`
`approved|rejected|returned|cancelled`, `decisions[]`). A `not-required` answer has no event. The structure is checked by
a hand-written type guard at runtime (`approval-event.ts`); the neutral fixture schema is used by tests only and `ajv`
stays a dev dependency.

Processing, one transaction per message:

1. Find the request by `payload.approvalId`, falling back to `causationId` = the request `idempotencyKey` (a replayed
   200 can leave `approvalId` empty; it is stored from the event).
2. Take the `order-approval:<orderId>` lock and re-read inside it.
3. Insert the `external_approval_result` row with `ON CONFLICT (eventId) DO NOTHING` first: a redelivery of the same
   `eventId` has no further effect, also under concurrency.
4. Stale rule: a result is stored as `stale` (and logged) and changes nothing else when its `entityVersion` differs from
   the found request's version or the request version is below the highest version of that order and approval type
   (the service does not yet cancel an older open approval itself, so a second approval can exist).
5. Otherwise the request becomes `completed` (`outcome`, `outcomeReason` = comment of the last decision truncated to
   1000 characters, `completedAt`) and, if the order is still `AWAITING_APPROVAL`, the order state follows the pure
   machine: `approved` gives `APPROVED`; `rejected`, `returned` and `cancelled` give `NEEDS_MANAGER_DECISION` with the
   reason text. The order is never cancelled automatically.
6. After the commit an `OrderApprovalResolvedEvent` (orderId, orderUuid, outcome, approvalType) is published.

A result may arrive while the request is still `sent`; it is applied, and the sender's later write is a no-op because it
only updates a row that is still `sent` under the same lock. A result for an already completed request or an invalid or unparseable message is stored as `rejected` with a reason.
An approval unknown to Mivend (the topic can carry other sources, and a new consumer group reads the whole history) is
stored as `foreign`, pruned after 7 days and never an error: `ERROR_RESULT_STATUSES` in the result entity is the one
place the health and reconciliation views must use to decide what counts as an error. A late result for an order that
is no longer `AWAITING_APPROVAL` completes the request, leaves the order alone, logs a warning and puts the reason
(for example `approved but the order awaits a manager decision`) on the result row; it is never
dropped, never blocks the partition and never crashes the worker. The offset is committed only after the transaction
committed (the handler's promise resolves last); a database failure rethrows so the message is redelivered.

Result rows older than 90 days with status `applied`, `stale` or `rejected` are pruned every 6 hours in bounded batches;
requests are kept.

### Redrive of rejected results

A result the consumer rejects keeps the raw message body in `external_approval_result.rawPayload` (rejected rows only;
a body over 32768 characters is not stored). After a parser fix, the staff action `redriveRejectedApprovalResults(ids)`
(needs `RecoverIntegrationEvents`; the ids are the numbers after `approvals:` in the inbound errors list, where such rows
are `replayable`) re-runs the normal result path on the stored body, with no resend from the approvals service. Per
row, under the lock `approval-redrive:<id>` in one transaction: the rejected row is deleted and the body is processed
as a new message; a body that is valid now is applied once (`APPLIED`, `STALE`, `FOREIGN`), one that is still invalid
comes back as a rejected row with the raw kept (`REJECTED`). A second or concurrent redrive of the same row finds no row
(`NOT_FOUND`); a row without a stored body gives `NO_PAYLOAD`, a non-rejected row `NOT_REJECTED`. A failure rolls the
whole row back. Dismissing is not offered.

Consumer configuration (central worker only; names only, values come from env or secret files):
`EXTERNAL_APPROVALS_KAFKA_BROKERS` (comma list), `EXTERNAL_APPROVALS_KAFKA_TOPIC`, `EXTERNAL_APPROVALS_KAFKA_GROUP_ID`
(default `mivend-hub-approvals`), `EXTERNAL_APPROVALS_KAFKA_SSL` (`true` or `false`), `EXTERNAL_APPROVALS_KAFKA_CA_FILE`,
`EXTERNAL_APPROVALS_KAFKA_SASL_MECHANISM`, `EXTERNAL_APPROVALS_KAFKA_SASL_USERNAME`,
`EXTERNAL_APPROVALS_KAFKA_SASL_PASSWORD_FILE` (or `EXTERNAL_APPROVALS_KAFKA_SASL_PASSWORD`). A local stand uses a plain
connection without SSL or SASL. There is no on/off switch: when the setup is missing or the broker is unreachable the
consumer logs an error and retries with backoff (5 s doubling to 5 min) without affecting other consumers or the worker.

In production compose the variables are passed to the server and worker services; secret and CA files are mounted from
`EXTERNAL_APPROVALS_KEY_DIR` at `/run/external-approvals` (see `docs/deployment.md`). The Kafka account and its password file
are the same values erp-integration already uses.

When the consumer cannot start (missing setup or an unreachable broker) the first failure is logged as an error and the
repeats as warnings.

## Below-floor price requests (`price.below-floor`, #436)

A second kind registered next to the credit one in `APPROVAL_KINDS`; it uses the same request table, versioning, sender
and result consumer. An order a customer places is checked line by line against the floor price (`OrderFloorFactsService`
in price-entry: the floor and purchase price are computed server side, ERP-origin orders are not checked).

- `documentId` is the order `uuid`; `documentVersion` follows the body hash like credit (a changed price or floor is
  the next version, the same body is a no-op). `initiator` is the customer's assigned manager (`Counterparty.managerErpId`).
- Body: `counterparty`, `currency`, optional https `documentUrl`, and `lines[]` with `productId` (the product's ERP id,
  `product.customFields.externalId`), `productName`, `quantity`, `price`, `floorPrice` and `purchasePrice` (exact
  decimals, per unit) and `reason` (`below-floor`, or `no-floor`). Lines below the floor and lines without any floor are
  sent together in one request: a `below-floor` line carries `floorPrice`, a `no-floor` line carries none (the service
  refuses one that does) and always goes to the purchaser step, which decides the price. The multiplier never leaves Mivend,
  and `participants.purchaseResponsible` is omitted because the product master carries no purchase responsible.
- Client purchase facts (#455), optional and defined in the published contract from 2.1.0 (Work validates codes, ranges and the client link host, and
  shows a "sales facts" block on the card). `clientPurchases`
  holds `clientUrl` (manager portal client card) and `periods[]` of `code` (`30d`, `6m`), `from`, `to` (ISO dates, `to`
  exclusive = the start of the day after the request date, UTC; `from` = `to` minus 30 days or 6 months), `amount` and
  `ordersCount`. `amount` is the analytics service's net sales of the client in RUB (sales minus returns plus
  corrections), VAT basis exactly as it reports (documents stating no basis count as VAT-inclusive; documents whose total
  excludes VAT are not converted), `ordersCount` its count of realization documents. Each `lines[].purchases[]` has
  `period`, `quantity` (base units: row quantity times unit coefficient, 1 when absent) and `amount` (RUB, VAT-inclusive
  line amounts) of this client and product from our mirror of ERP documents: posted, not deletion-marked, not deleted
  realizations (`goods-and-services-sale`, goods rows) minus customer returns (`customer-goods-return`) of the same
  client and product, RUB documents only, one query for the whole order. There is no client-level quantity (mixed units).
- Turnover links (#456, contract 2.3.0), `price.below-floor` only (other kinds get a 400): top-level optional
  `turnoverClientUrl`, `turnoverBrandUrl`, `turnoverPositionUrl`, built from `MANAGER_PUBLIC_URL` as
  `/analytics/orders` with repeated URL-encoded name params `customers`, plus `brands` (one brand shared by all lines)
  or `products` (a request with a single line). A link whose name or base URL is missing, or longer than 1000
  characters, is omitted; Work drops a foreign host silently.
- The facts are read once, when a request is about to be stored (`ApprovalKind.enrich`, never in guards, sweeps or the
  hash), with a 3 s budget; they never enter the body hash, so their daily drift creates no new version. A field that
  cannot be read (timeout, analytics not configured or unavailable, SQL error) is absent, never zero; a successful read with
  no purchases is a real zero. Lag: the realization stream is not reconciled upstream and an unposted document does not
  reach us, so recent purchases can be missing; the analytics service has its own lag.
- Work takes quantity and amount of a purchase period and a client period total only from 0 up: a period netted negative by returns is left out (absent, never zero or negative), so the approver sees no figure for it, not a low one.
- The facts are read outside the approval lock and transaction (`prefetchEnriched`, only when the body hash differs
  from the latest version), so a slow or failing lookup never holds the lock or aborts the transaction; the line query
  runs in its own short transaction with a `statement_timeout`. After one failed analytics call the analytics part is
  skipped for 60 s in that process.
- The migration builds the partial index on `erp_sales_document` non-concurrently (a short write lock on that table);
  release applies migrations before the services take traffic.
- A product on a flagged line without an ERP id cannot be requested: the order is held (`approvalState`
  `NEEDS_MANAGER_DECISION`, `approvalReason` `FLOOR_PRODUCT_WITHOUT_ERP_ID`, no request).
- The customer always completes the order: a missing assigned manager never refuses it at checkout. The order is placed and held (`FLOOR_NO_MANAGER`, `NEEDS_MANAGER_DECISION`) until a manager is assigned (the held re-evaluation sweep then requests the approval), or the order is changed or cancelled. The hard bans apply to the manager's approval step, not to the customer.
- Placement: the floor is an input of `decidePlacement` (`floorApproval`); a cash or deferred order with such a line goes to
  `manager-confirmation`, so the automatic reserve does not run, and the placement listener writes the request. A card
  order is not held at placement for a floor approval (`floorApproval` is false for card): the customer pays, the order is reserved after payment and meets `ApprovalPendingError` as usual, so it then waits for the approval.
- Last guard before the ERP: `order-submitted.builder.ts` asks `OrderFloorGuardService.blocksSend` (read only) and skips with the
  approval reason when the order would need a floor approval and the latest request of the current body is not approved
  (no override passes; a held order is always blocked). The sweep (`FloorApprovalKind.findUnrequested`, orders waiting or reserved, not sent, updated more than 5 min ago,
  scanned in a bounded batch) queues the missing request. A manager confirming before the request exists is covered by this guard.
- A manager's manual price below the floor (`requestPriceAdjustment`, check `manager.price-adjustment-floor`) opens no internal
  internal request any more (the `priceAdjustmentApproval` type is removed): the price is applied to the line at once and
  `OrderLinesEditedEvent` (kind `discount`) re-evaluates the order, which asks for this kind like any other edit. A manual
  discount opens no internal request either (see "Discount above the limit").
- An order over both limits gets two requests; the aggregate order state is described in "Order mechanics".

## Cause removed before a decision (#508)

An open approval whose cause is gone must not wait for a human. `ApprovalCauseReevaluationService.reevaluateOrder` is the one
entry point; each kind plugs in an `ApprovalCauseAdapter` (`APPROVAL_CAUSE_ADAPTERS`; credit first) that judges with the
placement's own check code (`DeferredCreditAssessmentService`, read under `order-approval:<id>` and `credit-exposure:<counterparty>`,
failing closed). Triggers: `CounterpartyCreditFactsChangedEvent` (ERP credit update, settlement document and balance, after commit), a
5-minute sweep (batches of 100 open orders walked by id with a process-local cursor that wraps, so every request is reached), and the staff action "recompute checks" (`OrderRecomputeHookRegistry`; it also
re-judges a hold that has no request yet through `ensureRequested`). The read-only query `orderApprovalCauses(orderId)` (ReadOrder, visible orders) returns `[{approvalType, causes}]` with cause codes `limit-exceeded`, `overdue` (also `prepayment`, `not-limit-controlled`, `unassessable`) for the open approvals that still hold; the client translates by code.

When the verdict is "no cause remains" the request is closed through the cancel intent (`POST /approvals/{id}/cancel`, reason
a Russian phrase constant per adapter, e.g. "Причина устранена: ..."; work.init.1 confirmed no new contract value is needed), the order
aggregate is recomputed (nothing left to wait for means `APPROVED`) and `OrderApprovalResolvedEvent` (`approved`) runs the
normal release. While a cause remains nothing changes (hard bans stay, no override). A result that races the close is
decided by the order lock: the first writer wins, the other is a no-op. `CreditFactsService.load` treats a placed order
as not required once the live assessment shows no excess and no overdue (except while it awaits a manager decision).

## Cancelling open order approvals (#436)

When an edit leaves no kind required (`order-edit-reevaluation`) or the order is cancelled (`applyCancelled`), every open request
of the order is cancelled, in the same transaction and under the order lock that writes the order state; no HTTP happens there.

- A `queued` request (never sent) and a `failed` one end locally: `completed` with outcome `cancelled`, no call. A `sent` or
  `accepted` one gets the cancel intent on its row: `cancelKey` (the `Idempotency-Key` of the cancel call, a new uuid),
  `cancelReason`, `cancelRequestedAt`, `cancelNextRetryAt`. A `sent` request that never got an approval id ends locally once its send
  lease is over (a lost create answer for it is left to the service's own expiry).
- The sender task (same 15 s task as the create call, central only) claims intents with an approval id and posts
  `POST /api/v1/approvals/{approvalId}/cancel` with `{"reason"}`, the API key and the cancel key, outside any transaction.
  `200` (state `cancelled`), `404` and `409` with `outcome: cancelled` mean done; any other `409` outcome (already approved or
  rejected) is recorded in `cancelError` and the intent ends, the result event of that outcome completes the request as usual;
  `5xx`, `401`, `408`, `425`, `429` and network errors retry with the create call's backoff and 24 h budget counted from
  `cancelRequestedAt`; other answers stop with `cancelError` set and are visible in the row.
- The service refuses to take a cancelled `documentVersion` again, so when the order later needs the kind again with the same
  body, `ensureRequested` sends it as the next version.
- The result event `approval.cancelled` whose `causationId` is the stored `cancelKey` is applied without touching the order:
  the request completes as `cancelled`, the result row is `applied` with reason "cancelled by this system", no event is published.
  A cancel the service made on its own (any other `causationId`) still returns the order to a manager decision for the current
  revision. A cancelled request is left out of the order aggregate, so a later result of another kind does not hold the order.
  A `cancelled` event may carry no `decisions`; it is read as an empty list.

## Sales plan approvals (`sales-plan.approval`)

Every level of a sales plan submits its own part (`docs/sales-planning.md`, "Parts"); mivend keeps no sign-off step of its own. A part
is the anchor line (a manager, head or department line) with everything below it, or one company of a company plan (all its KPI lines,
`docs/sales-planning-company-plan.md`), and each part revision is its own request.

1. Submitting a part (`SalesPlanPartService.submit`, under the plan lock) writes the part status and, in the same transaction, one
   `external_plan_approval_request` row through `PlanPartRequestPort`, which the approvals plugin fills at startup on the central
   instance (unique `(partId, partRevision)`: sending twice is one request; a branch instance answers that the service is not connected).
   No HTTP happens in the user's transaction. The row keeps the exact body and a stable `Idempotency-Key`; `documentUuid` and `documentVersion` are the
   `documentId` (the part uuid) and `documentVersion` (the revision) the service sees.
2. The sender task (every 15 s, central only) claims due rows, posts outside any transaction and records the answer with the order
   flow's mapping and retry policy. A terminal answer or an exhausted budget marks the row `failed` and returns the part to its
   author (`returned`, the reason as the comment); `not-required` approves it. An unreachable service is a delay.
3. A result whose approval or `causationId` belongs to a part request is applied under the plan lock (`sales-plan:<id>`): the result row
   is inserted first (`ON CONFLICT (eventId) DO NOTHING`); a result for another uuid or revision is stored as `stale`; a repeat on a
   completed request as `rejected`; otherwise `SalesPlanPartService.applyDecision` moves the part: approved locks its lines,
   rejected and returned go back to the author with the approver's last comment, and a `cancelled` result for the current revision means the service ended the request, so the part goes back to its author (`returned`, "cancelled by the approvals service"); a cancelled result for another revision is stale. A decision for a part
   that is no longer waiting is stored `stale`, never `applied`. When every top line has an approved department part the plan version
   becomes approved (the previous approved version is superseded).
4. A revision of a returned or rejected part sends a request with the next `documentVersion` for the same `documentId`; the service
   cancels the open one. Withdrawing a submitted part is not offered until the service ships cancellation.

Request body (the pinned request schema lists the kind): `approvalType` `sales-plan.approval`, `documentId` the part `uuid`, `documentVersion` the part revision,
`initiator` and `participants.manager` the ERP user id of the submitter, `currency` the default channel currency, optional https
`documentUrl` (`<MANAGER_PUBLIC_URL>/sales-plans/<plan id>`), and `salesPlan`: `number` (the part number), `period.from`/`to`, `basis`,
optional `justification`, `scope` `{kind, subjectName}` (kind `department`, `head`, `manager` or `company`; for a company `department` carries the company ERP id and legal name), `department.id`/`name`, and `totals`
(`metric`, `amount` as an exact decimal string of the part's top line; a count KPI sends metric `active-customers` with an integer string of at most nine digits, one total per request; a weight KPI sends metric `weight-kg` with the kilograms as an exact decimal string of up to three decimals, a minus sign allowed, no unit field, one per request, Work contract 8.2.0; the KPI code stays in the plan; a money part sends the metric of its KPI's fact source, `turnover` or `gross-profit`, so a custom KPI on those sources is sent under the source's metric, and a money KPI with any other or no fact source is refused at submit with `PART_KPI_NOT_APPROVABLE`, the part staying a draft with `blockedReason` `KPI_NOT_APPROVABLE`, nothing stored or queued).

The health view (`externalApprovalHealth`) counts the plan part requests with the order ones in the request counts and the oldest waiting
age; its problem list stays about orders (it carries an order id and code), so a failed part request is visible to its author as a returned part
with the reason and not in that list.

## Sales plan cancellation (`sales-plan.cancellation`, #446)

An approved, active plan is cancelled only through the service (the head of sales or the general director decide; mivend adds
no approver logic). `requestSalesPlanCancellation` writes the `sales_plan_cancellation` row (a numeric `number` from its own
sequence, one `pending` row per effective version) and, in the same transaction under the plan lock, one
`external_plan_cancel_request` row. Asking again while it waits returns the same request.

Body: `documentId` the uuid of the effective plan version, `documentVersion` 1, 2, ... per request of that version,
`documentNumber` the cancellation number, `initiator`, optional https `documentUrl`, `currency` only with a money total, and
`salesPlanCancellation`: `number` (`<plan>-NN`), `period`, `department`, `scope` (kind `department`, or `company` for a company plan), `reason`, `totals`
(the money top lines by fact source, `turnover` and `gross-profit`, one total per metric, the first KPI of a metric wins and a KPI without such a source is skipped, plus `active-customers` when the version has exactly one count top line; omitted when none applies (the body then carries no `totals`); `currency` only with a money total), `composition`
(`customerCount`: distinct partner lines (the field name is the published contract's); `productTerritoryCount`: territory plans only, from the frozen ranges), `planUrl`.

A plan whose period is over is asked by the company-wide scope alone (`PLAN_CANCEL_ENDED_DIRECTOR_ONLY` otherwise); the request, the reason
and the routing are the same, mivend adds no sign-off.

Sender, retry and result routing are the plan part ones. `approved` cancels the version, clears `effectiveVersionId` and the
next planner pass closes open `plan.review` tasks; the redo is the normal `reviseSalesPlan`. `rejected` keeps the plan active
with the comment; `returned`, `cancelled` and a terminal send error mark the request `returned`. An approval for a version
that is no longer effective, or of a plan that has an open version, is `stale`. The event may arrive before the HTTP answer; `auto` is stored on the cancellation.
The external tab lists these rows as type `plan-cancel`, visible like the whole plan.

## Slice set approval (`slice-set.approval`, #466)

A slice set is a management decision about the commercial focus, so it is approved only through the service (the approver
is chosen by roles in the service; an initiator who is the approver skips the step there, mivend adds no approver logic).
`requestSalesSliceSetApproval` (right `ManageSalesPlanKpis`) writes one `sales_slice_set_approval` row (`number` from its own
sequence, `revision` per set, `contentVersion` of the set at request time, one `pending` row per set) and, in the same
transaction under the set lock, one `external_slice_set_request` row. Asking again while it waits returns the same request.

Body: `documentId` the uuid of the set, `documentVersion` the revision, `documentNumber` the request number, `initiator`,
optional https `documentUrl` (the set card, `/planning/slice-sets/<code>`), `sliceSet`: `code`, `name`, `dimension`, `activeMemberCount`, `activeRuleCount`,
`members` (`name`, optional `validFrom`/`validTo`; at most 5000) and `rules` (`text`, optional dates; at most 1000) that have not ended (a future start is included, so a set for the next month is not shown empty), names only, never ids,
both counts equal the list lengths (a set over a cap cannot be submitted), optional `setUrl`. Sender, retry and result routing are the plan cancellation ones.

`approved` makes the set `approved`; `rejected` keeps it a draft with the comment; `returned`, `cancelled` and a terminal send
error mark the request `returned`. An approval for a set whose content changed after the request (`contentVersion` differs) is
`stale` and the set stays a draft. `requestSalesSliceSetApproval` returns an open `pending` request even when the content has moved on since; that approval then ends `stale` and a new request is needed. System cases (`stale`, `returned`) store no comment; the manager portal shows them by status, and `comment` holds only the approver's own text. The external tab lists these rows as type `slice-set` (document id is the set code) to holders of `ManageSalesPlanKpis`. The kind is part of the published contract since 5.5.0; `dimension` is a dictionary code (brand, productGroup,
customerGroup, priceType, organization, product) and a new code needs its row on the approvals service side first.

## External tab and card link (#435)

The admin query `externalApprovals(options)` lists order and sales plan part requests (one derived table over both request
tables) on the shared list filter engine: whitelisted fields, bound values, `take` clamped, `take: 0` is a count. Order rows
follow the caller's order scope and need `ReadOrder`; plan rows follow the sales plan scope and need `ReadSalesPlans`; each
kind is hidden without its right. `state` is derived (`queued`, `waiting`, outcome, `failed`, `not-required`).
`approvalUrl` is built on the server as `<EXTERNAL_APPROVALS_BASE_URL origin>/approvals/<approvalId>` and is null until the
service has answered with an approval id or when no valid base URL is configured. The service UI lives on the same host as the API, so the card is `<host>/approvals/<approvalId>`. The manager portal shows the list as the "External" tab of Approvals and the
same link on the order card.

Size and cost: one request row per order approval and one per submitted plan part revision, so the tables stay in the
low tens of thousands of rows. The union is a derived table recomputed for every page and every count; an index on
`external_approval_request.createdAt` is not needed until the tables grow well past that. Plan rows are scoped by the part's
anchor line (`SalesPlanPartVisibilityService`: own line and below, whole plan for the owner, a parent-department head and the
company-wide scope). That service materialises ids with explicit ceilings (10,000 plans, 100,000 lines for the plans that are
only partly visible); above a ceiling the read fails with the shared `QUERY_TOO_LARGE` error, never a truncated answer.

## Order mechanics

The reservation gate, release on approval, cancel rule, edit re-evaluation, export skip and the
no-manager placement refusal are described in `docs/order-flow.md` ("External approval state").

## Health and reconciliation

The admin query `externalApprovalHealth` (permissions `ManageErpIntegration` or `ReadExchangeHealth`, like the other
exchange health reads) compares requests sent with results received, and the manager portal shows it as the
"External approvals" section of the integration health page.

- Requests by status (`queued`, `sent`, `accepted`, `not-required`, `failed`), `waiting` (accepted, no result yet) and
  completed requests split by outcome (`approved`, `rejected`, `returned`, `cancelled`), plus the age of the oldest
  waiting request.
- Result rows by status. `foreign` results (another source's approvals) are shown on their own and never counted as an
  error; `ERROR_RESULT_STATUSES` in the result entity is the single list of error statuses (`errors`).
- A problem list, oldest first, capped at 50 rows with `problemsTruncated` as the explicit signal that more exist:
  failed requests (last error and HTTP status), requests waiting longer than 24 hours, and orders in
  `NEEDS_MANAGER_DECISION` with the reason. The reason code (`reasonCode`) and the detail (`detail`) are returned
  separately; the portal translates the code and shows the detail as data.
- Reads are SQL aggregates; migration `ExternalApprovalHealthIndexes1791615200000` (non-transactional, `CONCURRENTLY`, validity checked) adds two partial indexes (open
  requests by status and send time, and orders whose approval state is not `NOT_REQUIRED`).

## No manager override, edits and holds

- The floor price and the credit limit are hard bans decided only by the external approvals service (#436). A staff
  confirmation or manual reservation of an order in `AWAITING_APPROVAL` or `NEEDS_MANAGER_DECISION` is refused
  (`ApprovalPendingError`, codes `APPROVAL_PENDING` / `APPROVAL_NOT_PASSED`; the manager portal shows a translated
  message). After a rejection, a return or a failed request the manager changes the order (a new request version through
  the edit path) or cancels it. `NEEDS_MANAGER_DECISION` therefore means: change or cancel the order.
- A kind that cannot be requested still blocks: no customer, counterparty or assigned manager (`FLOOR_NO_MANAGER`,
  `CREDIT_NO_MANAGER`) or a product without an ERP id (`FLOOR_PRODUCT_WITHOUT_ERP_ID`) holds the order in
  `NEEDS_MANAGER_DECISION` with that reason, in every approval state except while another request is open. The
  aggregate (`computeOrderApproval` with the holds) decides the state; an approved credit never releases an order that
  has a floor hold, and the floor send guard blocks a held order whatever its state.
- An edit withdraws the open requests of a kind that is no longer needed while another stays; a withdrawn request
  (cancel intent set) is out of the aggregate and a late result for it is recorded as `stale`, never applied. A request
  that ended locally without an approval id is logged as a warning.
- The sweep for orders without a request has no age ceiling: a long-held order still gets its request.
- A request whose newest row of a kind ended `failed` (the service was down past the retry budget) is resent as the next
  version by the next `ensureRequested` of that order, a rejected or returned result never is. A sweep (5 min,
  `RequestResweepService.resendFailed`) does it without an edit: orders in `REQUEST_FAILED`, the failed row older than
  30 min, at most 100 orders per run and 5 failed versions per order and kind (after that only an order edit resends).
- Holds whose cause can vanish without an edit (`FLOOR_NO_MANAGER`, `CREDIT_NO_MANAGER`,
  `FLOOR_PRODUCT_WITHOUT_ERP_ID`, `DISCOUNT_NO_MANAGER`, `DISCOUNT_PRODUCT_WITHOUT_ERP_ID`) are re-evaluated by a sweep (5 min, `reevaluateHeld`, oldest first, at most 100): the
  normal `ensureRequested` runs under the order lock, creates the request once the hold is gone (state
  `AWAITING_APPROVAL`, or `NOT_REQUIRED` when nothing is required any more); a hold that still applies writes nothing.
- Editing lines or delivery is refused once the order is sent to the ERP (`OrderLineEditGuard`: ERP id, or a
  submission already sent), so an edit event never reaches `reevaluateEditedOrder` for an exported order; an edit
  before export releases the reservation, so a held order is re-evaluated, never an exported one.

## Discount above the limit (`discount.above-limit`, #437)

A manual order-line discount is applied at once by staff and the order is held from the ERP send until the approvals
service answers; the limit table lives there and nothing local exists (the per-employee `DiscountLimit` table, its API, its
right and its UI are removed; the manager portal has no limits dialog and no per-line limit hint, the order-level
approval card shows the real state).

- **Facts.** `OrderManualDiscountFactsService` (price-entry) returns the judged lines: manual price deeper than the automatic
  one (`LineDiscountService.limitApplies`), with a positive discount. Orders from the ERP are not checked. The request is
  built when any line has a discount that is still positive in the decimal prices sent.
- **Body.** `documentId` is the order uuid, `documentVersion` the request version, `initiator {erp, id}`, `currency`,
  optional `documentUrl` and `counterparty`, and `discountLines` (`lineId`, `productErpId`, `referencePrice`,
  `effectivePrice`, `percent`). The percent is computed from the same decimal prices, rounded to two decimals, so it matches
  what the service recomputes (tolerance 0.01 point). Lines are ordered by id so the body hash is stable.
- **Initiator.** The staff member who set the price: `manualPriceSetterErpId` on the order line (the administrator's ERP id,
  written where `manualUnitPrice` is written; empty for a login with no ERP id). One distinct setter across the judged
  lines is the initiator; none, or several different ones, falls back to the counterparty's assigned manager ERP id; with
  neither the order is held with `DISCOUNT_NO_MANAGER`. A product without an ERP id holds it with `DISCOUNT_PRODUCT_WITHOUT_ERP_ID`.
- **Answers.** Within the initiator's level the service answers `not-required` and sends no event (the guard passes). Above the
  director limit it answers `in-progress` and at once publishes `approval.completed` rejected (`auto`, reason
  `above-director-limit`); an initiator who is the approver gets an automatic approval (`initiator-is-approver`). The result
  consumer is idempotent and order-independent: a result that arrives while the request is still `sent` completes it and the
  sender's later write is a no-op; the other order gives the same final state.
- **Hold.** Rejected, returned or cancelled keeps the order in `NEEDS_MANAGER_DECISION` with `DISCOUNT_ABOVE_LIMIT`; no manager
  override. The customer still completes checkout. A newer version supersedes the open request through the usual edit path.

## Guards right before the ERP send (#437)

Each guard is an order check at `pre-send-to-erp` with default `hold` (#463): `order.price-approval`, `order.discount-approval`,
`order.credit-approval`, `order.prepayment-unpaid`. Price and credit are hard (no policy weakens them); the discount and
prepayment policies can be relaxed, which releases only the send: an order still waiting on its approval state stays held.
The order builder skips the send, with a distinct reason, until each check passes; a skipped send is rebuilt by the held-send redrive (events and a periodic sweep).

- **Floor** (`OrderFloorGuardService`): a line below or without a floor needs an approved request of the current body.
- **Discount above the limit** (`OrderDiscountGuardService`): an order with a judged manual discount needs an approved (or `not-required`), not withdrawn `discount.above-limit` request whose body hash equals the current body, so any change of a line, price or setter makes the old approval stale. A held order is always blocked.
- **Credit, live** (`OrderCreditGuardService`, skip reason `waiting for a credit limit approval`): the limit is evaluated again at the send, not only at placement. An order over the limit needs an approved, not withdrawn `credit.limit-exceeded` request; with no manager to ask it stays held. The credit facts treat an order as over the limit when the stored placement says so or the live assessment does (a card pays its excess and is left out). A skipped credit send makes the sweep request the approval. The limit of a counterparty only is used; a contract-level limit is not read.
- **Prepayment** (`OrderPaymentGuardService`, skip reason `waiting for the payment of a prepayment order`): a customer with no credit limit or no payment delay is a prepayment customer; the order is sent only when its settled payments cover the order total. A manager's confirmation of the payment received (`confirmPaymentReceived`) settles it and re-drives the send. The request is never sent automatically (neither on placement nor by the sweep): staff send it with the order card action "Request a credit limit" (`requestOrderPrepaymentApproval`, needs `ConfirmOrder`, order scope, idempotent while a request is not withdrawn; the actor is journaled as an order history note). It is a `credit.limit-exceeded` request with `credit.reason = "prepayment"` and `credit.limit = 0` (currentDebt and orderAmount as usual); a customer without a manager is refused. The default path stays waiting for the payment or the staff confirmation of a bank document; an order edit withdraws an open request and staff ask again. An approval is bound to the amount: the send passes unpaid only while the latest request is approved, not withdrawn, and its `credit.orderAmount` equals the order's current total; an edit that changes the amount makes the approval stale (the action is offered again and the new body goes out as the next version). Approved so, it lets the send through unpaid; rejected, returned or cancelled keep it blocked. The result event may carry `payload.creditReason`; the parser does not read it. A customer with a limit keeps the over-limit flow.

## Soft reservation (#437)

When a request is created, the order holds its free stock internally for 4 days (`softReservationMinutes`) so it cannot be
sold meanwhile; it is best effort, never sent to the ERP, released on rejection, cancel or edit, and turned into the real
reserve on approval. Details: `docs/order-flow.md` "Soft reservation while an order waits for approval (#437)".

## Manager order card

An order whose approval state is not `NOT_REQUIRED` shows an "External approval" block with a status badge
(translated by the portal) and the reason. `approvalReason` holds a stable code (`REQUEST_FAILED`, `APPROVAL_REJECTED`,
`APPROVAL_RETURNED`, `APPROVAL_CANCELLED`, `PRICE_BELOW_FLOOR`, `FLOOR_PRODUCT_WITHOUT_ERP_ID`, `FLOOR_NO_MANAGER`, `CREDIT_NO_MANAGER`, `DISCOUNT_ABOVE_LIMIT`, `DISCOUNT_PRODUCT_WITHOUT_ERP_ID`, `DISCOUNT_NO_MANAGER`; `APPROVAL_REASON_CODES` in `shared`) that the portal
translates (an unknown code is shown as it is); `approvalDetail` holds the data next to it: the approver's last comment, or
`HTTP <status>` / the short error class of a failed request, shown as data. `approvalState`, `approvalReason` and
`approvalDetail` are not in the shop API (`public: false`) and read-only; staff read them through the admin API.
Placing an order on behalf of a customer opens the storefront (acting mode). A customer without an assigned manager still
places the order; it is held with `CREDIT_NO_MANAGER` / `FLOOR_NO_MANAGER` until a manager is assigned or the order is changed or cancelled.

## Commitment warning task (`commitment.warning`, #546)

Built against Work contract 8.5.0; the service pin is 9.3.0 (9.3.0 adds the kind `contract.signed-copy-block-soon`, see `docs/scan-verification.md`; 9.2.0 adds the kind `equipment.settlement`, see "Equipment settlement act"; 9.1.0 adds the optional `equipment` object to the credit-change kinds; 9.0.0 slice sets send members and rules). Planner every minute (central), sender every 15 s,
the decision task pattern: table `external_commitment_warning_task`, claim, HTTP call without a lock, record.

- Trigger: the forecast condition of the commitment tracking (`docs/contract-commitment-tracking.md`, Forecast): live commitment, judged (not `GRACE`,
  not `UNAVAILABLE`/`STALE`), `forecastRatio` below 1, 0 to 7 days (`FORECAST_DAYS`) left in the period. It is read from `contract_commitment_fact`.
  This replaces the local manager notice; the customer notice is unchanged.
- Key: `businessKey` = lower-case commitment uuid + `:` + period end (`yyyy-MM-dd`), unique on the row, so one task per commitment and period end.
  `commitmentWarning.commitmentId` is the commitment uuid, the same value as `documentId` of `commitment.non-fulfilment`: Work closes the open
  warnings of a commitment when its non-fulfilment request is filed, by that uuid.
- Body: `assignee` the counterparty's assigned administrator's ERP id, else its `managerErpId` (no manager, partner name or public URL: nothing is filed, with a warning);
  `documentUrl` the contract page of the manager portal; `commitmentWarning` = `partnerName`, `counterpartyName`, `commitmentText` (English, target and period),
  `projectedShortfallPercent` = `round((1 - forecastRatio) * 100, 1 place)` clamped to 0..100, `periodEnd`, `commitmentId`.
- Revisions: 1 opens. A higher revision with the full payload only when the percent moved by at least 1 point from the last revision queued.
  Close = higher revision, `closed: true`, no `commitmentWarning` (and the same `documentUrl`) when the forecast reaches 1, the commitment is met, ended or its contract terminated.
  A closed task is never reopened. An open task keeps its first assignee. If the person finishes it in Work, the next revision is answered 409 and the row closes.
- After a `commitment.non-fulfilment` request is filed for the period nothing more is sent (Work closes the warnings itself). The sender claim first closes
  locally (`auto-closed`, same transaction) every queued, never-tried first warning whose filing exists; a filing that commits between that check and the claim
  can still let one warning out, which Work then closes itself.
- Concurrency: the planner decides under the advisory lock `commitment-warning:<uuid>` in one transaction; two parallel runs queue one row. A failed send stays
  queued and is retried, then re-queued by the planner; the failed count shows in the approvals health.

## Territory transfer approvals (`territory.transfer`)

Every territory transfer request (`docs/territories.md`, "Transfers") goes to the service; mivend never decides that no
approval is needed. The pattern is the sales plan one: `TerritoryTransferService.submit` writes the status and,
in the same transaction, one `external_transfer_approval_request` row through `TransferRequestPort` (unique `(documentUuid, documentVersion)`;
a branch instance answers that the service is not connected). The sender task (every 15 s, central only) posts outside any transaction with the
order flow's mapping and retry; a terminal answer or an exhausted budget returns the request (`returned`, the reason as the comment) and
`not-required` approves it. An automatic approval (the initiator is the approver) arrives as an ordinary result.

Body: `approvalType` `territory.transfer`, `documentId` the request `uuid`, `documentVersion` 1, `initiator` and
`participants.receivingHead` as ERP user ids (they may be the same person), optional https `documentUrl`
(`<MANAGER_PUBLIC_URL>/territories/<source territory id>`), no currency, and `territoryTransfer`: `number`, `fromTerritory` and `toTerritory`
(`{id: territory uuid, name}`), `counterparties` (`{id: ERP id, name}`, at most 500), `reason`, `effectiveDate` (the day of the submit: the earliest day the move can happen; it takes the day of the approval,
`docs/territories.md`, "Effective dates").

The result (`approval.completed`) is found by `approvalId` or `causationId` (the request key or the cancel key), applied under the channel lock of the request and stored in
`external_approval_result` like the other kinds: approved moves the members, rejected, returned and cancelled leave them; another version or a
request that is no longer submitted is `stale`.

Cancelling a submitted request: a row that was never sent is closed locally; otherwise the sender calls `POST /api/v1/approvals/{approvalId}/cancel`
with a stable `Idempotency-Key` and repeats until it gets an answer (200, 404 and 409 all mean the approval is off the open list).
The approval card link in the portal is built from the approval id and `EXTERNAL_APPROVALS_BASE_URL`.

### Product range transfers (`territory.product-transfer`)

A transfer of kind `product` uses the same outbox table, sender, cancel sender and result handling. Body:
`participants.receivingHead` (the head of the target territory; equal to the initiator means the service approves it
itself) and `territoryProductTransfer`: `number`, `fromTerritory`, `toTerritory` (`{id, name}`), `productsCount`,
`products` (`{id: product ERP id, name}`, the first 500 by name; a product without an ERP id is counted and not listed),
`affectedCustomersCount`, `reason` (at most 2000), `effectiveDate`. `selectionSummary` is not sent.

## Owner decisions that shape the order controls (#437)

Recorded 2026-12-08 so they are not asked again:

- **Prepayment.** A prepayment order is sent only when its settled payments cover the order total; an unpaid one waits
  (`order.prepayment-unpaid`, hold). Only an approved `credit.limit-exceeded` request with reason `prepayment` lets it
  leave earlier. This is deliberate, not a gap.
- **Customer acknowledgement.** At checkout a customer whose credit limit is exceeded (or who has overdue debt) must tick
  the acknowledgement each time (`CreditLimitNotice`). The repeated reminder is intended: the customer must understand that
  the order waits while the limit is exceeded, and it pushes towards payment. Do not remove it or remember it per customer.
- **Reservation terms.** `reservation.extension` stays one kind for extensions and manual terms (#357).
- **Multiplicity.** The cart does not block; the send is held.
- **ERP organization checks.** `erp.organization-stock` and `erp.contract-with-storage-organization` are checks whose consequence is policy data; the current defaults live in `docs/controls-inventory.md`, not here.
- **Posting and order status from the ERP.** The ERP does not return `posted` or a posting-failure reason in the registration result, and mivend sends no extra status fields; the status and the posting of an order come from the general document exchange (`docs/order-changed-handler.md`). No second check.
- **Company-wide discount grants.** They go through `discount.grant` with `scope = all-customers` (no counterparty list),
  decided by the marketer or the head of purchasing; a marketing activity document (#440) will later use the same scope.

## Discount grant approvals (`discount.grant`, #437)

A customer-scoped discount grant (rule, counterparties, `validTo`) is approved by the approvals service.
`DiscountGrantService.requestGrant` (price-entry) writes the `discount_grant_request` row (its `uuid` is the approval `documentId`, version 1), the
pending registry entry and, in the same transaction, one `external_grant_approval_request` row through `GrantRequestPort` (unique
`(documentUuid, documentVersion)`; a branch instance answers that the service is not connected). The port keeps the dependency one way: price-entry
declares it, external-approvals (which depends on price-entry) registers the handler, and the result handler calls `DiscountGrantApplyService` of price-entry.
The sender, the retry and the result routing by `approvalId`/`causationId` are the transfer ones; there is no cancel sender because a grant request has no withdraw action.

Special terms (#483): title, exception reason and commitment link are stored on the request only; the `discount.grant` body and the list rows do not carry them, so the approver does not see them until the contract adds fields. The card carries a title, a below-floor flag and a link to a contract commitment of one of the picked counterparties, or an exception reason instead of the link. The check `manager.special-terms-commitment-required` (stage `file-special-terms`, default `warn`) accepts a filing without a link when it carries an exception reason; an administrator switches the policy row to `block` to refuse it (owner decision 2026-12-13: start with `warn`, tighten once commitments are entered). With `block`, special terms for more than 20 counterparties cannot be filed (the picker offers a link only for 1 to 20 counterparties); the code never bypasses the policy. The register of special terms (`/commercial-terms/special-terms`, #487) reads a snapshot on the registry row: title, contract and commitment numbers, the below-floor ASK (`discount_registry_entry.allowsBelowFloor`, as asked; not what was approved, and no floor check ever reads it: coverage of the floor reads only `grant_floor_line` of the approved grant) and, on the card only, the exception reason (an internal text, not in the list rows).

Commitment level (#537): `discountGrant.facts.commitmentLevel` (`none`, `own`, `customer-signed`) is sent only when the request has one, and a
`customer-signed` request carries a `signed-commitment` link: the page of the special terms, which lists the signed paper (#541). Both are part of Work contract 8.2.0 (pinned); a Work still on an older contract refuses a body with the new key with 400, so
this ships only after the Work in use runs 8.2.0.

Benefit kinds (#499): `benefitKind`, `fixedPrice`, `unmetConsequence` (from the commitment miss action: `do-not-renew`,
`stop-further-application`, `recalculate`, `no-sanction`); `percent` is negative for a markup and may be for a fixed price.
`docs/pricing.md` "Special terms that set a price" has the rest.

Body: `approvalType` `discount.grant`, `documentId` the grant request uuid, `documentVersion`, `initiator` the filing staff member's ERP id (a login without
one cannot file: `UserInputError`), optional https `documentUrl` (`<MANAGER_PUBLIC_URL>/discounts`), no currency, and `discountGrant`: `number` (the registry
number, digits only), `discountRuleId` (the `erpId` the rule gets, `portal-<uuid>`; the rule does not exist before approval), `percent` (the percent of the
rule to be created; the highest step for terms given as steps, #540), `validTo` (`YYYY-MM-DD`), `counterparties` (`{id: ERP id, name}` snapshot, 1..500), `justification`, optional `supersedesDiscountRuleId`
(a renewal is a new request with a new uuid; the old rule is left as it is, as in the internal path, and expires by its own `validTo`).

Answers: `not-required` creates the grant at once (the same apply code as an approval, no event); `in-progress` waits for the event. The event is
authoritative and may arrive before the HTTP answer is recorded (auto reject `above-director-limit`, auto approve `initiator-is-approver`): the request row is
found by the request key, the apply runs once under the request lock and the late answer no longer matches an open row. Applying creates the rule, the
grant (the request number, `scopeType` `customer`) and marks the registry entry `materialized`; rejected, returned and cancelled create nothing and
mark the entry with that status. Because the approval can finish after `validTo`, an approved result whose `validTo` already passed creates no grant: the request
and the entry become `expired` with the reason stored.

### Funding shares on a grant (#529)

`discountGrant.facts` of the pinned contract has no funding field, so a request that states `fundingOwnPercent` and/or `fundingSupplierPercent` gets a bilingual funding line at the start of `justification` (after the benefit note). Absent shares add nothing. They are information only and the route never reads them.

A `partner.credit-change` and a `contract.credit-change` request whose counterparties hold a non-credit equipment contract (`docs/contract-ownership.md` "Equipment block") get one bilingual `EQUIPMENT` line per contract at the start of `justification`: value, written off, remaining, term end and shortfall, apart from the goods figures. The line stays for the approver view until Work shows the structured field; a turnover that cannot be read says so in the line and does not stop the filing.

The same request also carries the optional informational `equipment` object (Work contract 9.1.0: `currency`, `valueMinor`, `writtenOffMinor`, `remainingMinor`, `shortfallMinor`, `termEnd`; it does not affect the route). `contract.credit-change` sends the block of the single contract its lines change; `partner.credit-change` sums the readable blocks of the partner's counterparties and takes the latest term end (the maximum valid-to over the readable blocks). It is omitted when no block is readable (never zeros for unknown), when the blocks have different currencies or the block currency differs from the request currency (Work reads an absent currency as the request currency), or when the request changes several contracts; a member that is null or whose sum exceeds 1e15 is left out, and a null shortfall on a readable block adds nothing to the sum.

### Below the floor price (#487)

A grant may ask to sell under the purchase floor (`allowsBelowFloor`): only for a named list of 1 to 200 counterparties (the most one Work approval lists) and one value of a product group (a company-wide
grant or the whole assortment never goes under the floor). At filing the server scans the group's positions (the discounted price against `FloorPriceService`; a position with no floor
counts as under it; more than 200 such positions refuses the filing, well inside the 500 lines the approvals service takes; a position left at a zero price refuses it too, the service takes no zero price) and, if any are found, files the grant approval **and one `price.below-floor` approval for the whole document** (Work contract 8.0.0: `counterparties[]` with `id`, `name` and the customer page `url`, never together with `counterparty`) in the
same transaction (`external_grant_approval_request.component` `grant` or `floor`). The floor body is the order one: `documentId` `<request uuid>:floor` (the approvals service keys
an approval by source, type and documentId and a newer version of the same documentId cancels the open one), `documentVersion` the request version, one
unit per position, `reason` `below-floor` or `no-floor`, `documentUrl` the page of this grant (`/commercial-terms/special-terms/<registry entry id>`, the grant approval too; the list `/discounts` only when no entry is found). The body carries `documentKind` `discount-grant` (Work contract 6.20.0, pinned; the card words the document as a discount request; the field is allowed only for `price.below-floor`).
`floorBreakdown.rebateRefs[]` carry the page `url` of each agreement or program that holds the reserve (`/commercial-terms/rebate-agreements/<uuid>` or `/rebate-programs/<uuid>`), and the grant body's `counterparties[]` carry `url` too (`/customers/<id>`). The request applies only when the grant approval **and the** floor approval are approved (`floorRequired` is 1, `floorApproved`, `grantApproved` on the request, counted under the request lock); the first refusal,
return or cancellation settles it at once and later results are stored as stale (an approval still open in the approvals service is not withdrawn). The materialized `DiscountGrant` keeps `allowsBelowFloor` and one `grant_floor_line` (variant, approved price) per position the approvers saw: the order floor check
(`OrderFloorFactsService`) counts a line as covered only at a listed position, when its price is not below the approved one, until `validTo`, even if the floor has moved up since (the price was approved by name). A grant with nothing under the floor at filing opens nothing.
Only the approvals service decides a hard floor ban; there is no bypass in code.

The approver sees the percent and the counterparties, not the product scope: the contract (`DiscountGrant`) has no field for the price type, product group or thresholds.

`discountGrant.facts` (contract 6.33.0) is built at enqueue by `GrantFactsService`: `concessionEstimate` is the cost of the grant percent on the previous-period turnover (`SpecialTermsEconomicsService`), in whole minor units of the channel currency, `null` when the turnover cannot be read, the percent is not whole or the only figures are in another currency (never zero for that); `brandIds` and `categoryIds` are the manufacturer or category facet value of the scope (at most 500, sorted by id, `scopeSize` stays the true count); `scopeSize` is the counterparty count, or all counterparties for a company-wide grant.

`floorBreakdown` and `appliedDiscounts` (contract 6.34.0) go on `price.below-floor` lines: `floorBreakdown {purchasePart, maxRebateReserve, rebateRefs}` are whole minor units, while `floorPrice` and `purchasePrice` of the same line stay decimal currency units. The floor includes the rebate reserve (`docs/pricing.md`), so `purchasePart` is the floor before the reserve, `maxRebateReserve` the reserve per unit the floor check added (`purchasePart + maxRebateReserve` equals the line's floor in minor units) and `rebateRefs` the agreements and programs that make it up with their highest scale step (`ratePercent`); a partner without a live document sends 0 and an empty list. The facts come from the same `FloorPriceService.detailsForVariants` call as the floor, for an order and for the grant's floor lines (stored in the filed payload). `appliedDiscounts` come from the winner of the line in the newest price decision trace, as stable codes (`special-terms`, `promo`, `ladder`, `grant`, `manual`), `number` null; a grant's floor lines carry the breakdown only. The `discountGrant` object itself does not carry them.

A company-wide grant (no counterparties; since #544 only a marketing activity, never special terms) is filed the same way with `discountGrant.scope` `all-customers` (contract 0.11.0 of
the approvals service, current 5.7.0) and **no** `counterparties` field; a customer grant sends no `scope`, so its body and `bodyHash` are unchanged. The
service routes it to one step, decided by the marketer or the head of purchasing; it applies no discount limit table except the hard maximum (above it the
request is rejected automatically, `above-director-limit`), and the self-approval rule applies. Applying creates the rule and a grant with `scopeType` `all`.
Every grant, customer or company-wide, goes through the approvals service. The internal approval workflow is removed (#437): its tables and the old open
requests were dropped by migration, with no resolution step.

Dev and test seeds file customer grants with the seed gateway record `discountGrant` (`counterpartyErpIds`, `priceTypeCode`,
`percent`, `validTo`, `justification`, `decision` of `approved`, `rejected` or `pending`). It files the request through the product mutation `requestDiscountGrant`
and settles a decided one by feeding the approvals result handler an `approval.completed` message (`apps/server/src/__tests__/seed-delivery/approval-cli.ts`); test contours have no approvals service.

The task "counterparties without a territory" (`docs/territories.md`) carries at most 500 items in its body to Work, oldest first; the full total stays only in our
episode row (`external_territory_task_episode`), because Work has no field for it.

## Payment term extension approvals (`credit.term-extension`, #437)

A request to extend the payment delay of a counterparty is approved by the approvals service, which decides the route from its own table (days, overdue days,
amount; its thresholds are its own initial values): mivend holds no threshold, no limit check and no list of approvers, and the policy `manager.credit-term-extension`
and its migration-seeded rows are gone. `CreditTermService.requestExtension` (counterparty) refuses a login without an ERP id, an empty justification, extra days
not above 0 and a counterparty outside the caller's scope, then writes the `credit_term_request` row (its own new `uuid` is the approval `documentId`, version 1,
payload with the current term at filing) and, in the same transaction, one `external_credit_term_approval_request` row through `CreditTermRequestPort`
(the grant port pattern; a branch instance answers that the service is not connected). The mutation `requestCreditTermExtension` returns `{id, status}`;
`creditTermExtensionRequests(counterpartyErpId)` lists the requests of a visible counterparty; every request has a numeric human number (`number`, from the sequence `mivend_number_seq_credit_term_request`, instance code + 7 digits) shown with it and sent as the body's `documentNumber`. The manager portal lists them on `/documents/term-requests` (standard list: Filter builder, saved views, status chips with counts, URL state); the query `creditTermExtensionRequestList` serves it on the shared list filter engine, narrowed to the counterparties the caller can see.

Body: `approvalType` `credit.term-extension`, `documentId`, `documentVersion`, `initiator` the filing staff member, `currency` the default channel currency,
optional https `documentUrl` (`<MANAGER_PUBLIC_URL>/customers/<id>`), `participants.manager` the counterparty's manager ERP id (sent so the heads are found for the
client's manager; omitted when the counterparty has none), and `creditTermExtension`: `customer {id, name}`, `currentTermDays` (the ERP payment delay, without the
local override), `requestedTermDays` (current plus the extra days), `overdueDays` (`OverdueDaysAdapter`), `amount` (the requested amount, else 0) and `justification`.
There is no not-required level; when the initiator is every approver the service approves at once (`approval.completed` approved, reason `initiator-is-approver`),
and that event may arrive before the HTTP answer is recorded: the request row is found by the request key and the apply runs once under the request lock.

Applying an approved result is `CreditTermApplyService.applyExtension`, it sets `creditTermOverrideExtraDays` and publishes
`CreditTermApprovedEvent`. Rejected, returned and cancelled change nothing and mark the request. Dev and test seeds do not seed credit term extensions.

## Contract credit limit change approvals (`contract.credit-change`, #469)

Built against Work contract 6.14.0 (live on dev and prod; the approval request body is unchanged since 6.4.0). Routing follows the resulting figures: a decrease or a pure transfer between contracts answers 201 with state not-required and creditLevel 1 and no approval.completed follows, so the sender completes the request as approved at once and the limits are applied by the normal apply path; a small change is decided by the client manager (participants.manager, filled from the counterparty's manager); verified against the Work dev contour with a decrease, a transfer, a small and a big increase (not-required level 1 twice, level 5 twice, test requests cancelled); tests mock the approvals client. Same shape as the payment term
extension: request record (`contract_limit_change_request`, in `plugin-partners` because the caps need the partner), outbox row
(`external_contract_limit_approval_request`, unique `documentUuid` + `documentVersion`), sender task
the merged sender tick, result handler, port `ContractLimitRequestPort` registered on central.

- Body: `approvalType` `contract.credit-change`, `documentId` the request uuid, `documentNumber`, `documentVersion`, `initiator` the filing
  staff member (an initiator who is also an approver is skipped by the service; mivend only sends), `currency` required, optional
  `documentUrl` and `participants.manager`. `contractCreditChange` = `customer`, `limitChanges[]` (`level` counterparty | contract,
  `subjectId` the ERP id, `name`, `currentLimit`, `requestedLimit`, `currentDebtDays`, `requestedDebtDays`; exactly one derived counterparty
  line, at least one contract line, no repeated subject, at least one real change, at most 100 lines), `creditQuality`, `justification`
  (required, up to 4000). The schema and cross rules are in `request-contract/`. With the Work contract 6.22.0 it also carries `customer.url` and `limitChanges[].url` (the contract page, the customer page on the counterparty line).
- `creditQuality` comes from existing data only: `currentDebt` (positive balance in the request currency), `overdueAmount`,
  `overdueCount`, `oldestOverdueDays` (overdue documents of the settlement), `turnover12m` and `averageCheck` (counterparty metrics; the schema requires numbers, so approvers see 0 when
  the metrics currency differs or there are no sale documents), `onTimePaymentShare` and `averagePaymentDelayDays` null (no source yet).
- Routing (the larger-of rule), approvers and approver comments are the service's; mivend holds no threshold and no approver list.
- Answer 201 `{approvalId, state, creditLevel}`; results arrive as `approval.completed` / `approval.cancelled`: approved applies the limits
  (`docs/contract-ownership.md`), anything else closes the request and changes nothing. Redelivery is idempotent (status guard under the
  request lock plus the stored result row keyed by event id).

## Equipment shortfall notice (#492)

An equipment contract (`docs/contract-ownership.md`, "Equipment block") whose term has ended with a shortfall in state `OK` files one `commitment.non-fulfilment`
request, in the same planner task and with the same outbox table, sender and result handler; the request format and schema are unchanged.

- `documentId` is the contract uuid, `documentNumber` and the commitment number the contract number (digits only, else nothing is filed and a warning is logged), `participants.manager` as for commitments.
- One result row: `planned` the equipment value, `actual` the amount written off by the brand turnover (minor units), severity from their ratio; `goalText` states value, percent, brand and term.
- Idempotency: one request per contract uuid ever (a request of any period blocks a second), unique `(documentUuid, periodEnd)`, written under the same aggregate lock; an `UNAVAILABLE` block files nothing and is retried on the next tick.
- A row that Work refuses or that gives up after the retry window stays `failed`: the sender backs off and retries transient errors, then stops; nothing resets it or files a second request, and the contract is never a candidate again. Re-filing is a manual decision (delete the row).
- Candidates are contracts with a digits-only number, an initiator and a partner name, newest term end first, capped at 5000, so a contract that can never be filed does not crowd out others. The planner task runs the commitment and equipment planners both every tick and fails afterwards if either failed.
- The contract uuid links no special terms, so the freeze and restore steps change nothing and `freezeState` is set only when a freeze changed something.

## Equipment settlement act (`equipment.settlement`, #492)

Built against Work contract 9.2.0. Issuing the act (`docs/contract-ownership.md`, "Equipment annex and settlement act") files it as pending;
nothing is settled until Work answers. Every outcome (`write_off`, `carry_over`, `return`) goes through Work; there is no local sign-off.

- Planner: a pending act without an outbox row gets one in the non-fulfilment planner task (every tick, central), in the same outbox table
  `external_commitment_non_fulfilment_request`, sender and lock key as the commitment and equipment notices (`documentUuid` is the act uuid,
  unique with the issue date, so one request per act; the `Idempotency-Key` is stored on the row). The documents plugin knows nothing of
  Work: the planner reads `contract_document` and the body frozen in `actDetails`.
- Body: `documentId` the act uuid, `documentNumber` the act number (digits), `documentUrl` the contract page of the manager portal (host from
  `MANAGER_PUBLIC_URL`), `currency` required, `initiator` the counterparty's manager else the partner's responsible manager, `participants.manager`
  the counterparty's manager, `equipmentSettlement` = `partner`, `counterparty`, `contract` (id, name, url), `amountMinor` (the unrepaid part,
  1 to `equipment.valueMinor`), `equipment` (`valueMinor`, `writtenOffMinor`, `remainingMinor`, `termEnd`, always in full), `annexNumber`, `outcome`, a fixed
  English `reason`. `nextAnnexNumber` and `carryOverCount` only for `carry_over`, `returnedEquipment` only for `return`; the builder files nothing and logs a
  warning when a value breaks these rules, and `request-contract` refuses them like Work (`request-equipment-rules.ts`).
- Shared table, not a pattern: the equipment settlement requests live in the notice table `external_commitment_non_fulfilment_request`, told apart only by `requestBody->>'approvalType'`
  (the lookup, the sender and the lock key are shared with the commitment notices). The next approval kind gets its own request table or a deliberate shared design; do not copy this.
- Answer, per Work outcome (`EquipmentSettlementResultHandler`, tried before the commitment handler, which skips these rows; `applyResult` runs under the annex lock and returns `settled`, `voided`, `cancelled` or `ignored` with a reason):
  `approval.completed` approved settles the annex, rejected voids the act (shown as Rejected); `approval.cancelled` (cancelled in Work or withdrawn) sets the act state `cancelled` (shown as Cancelled) and frees the annex for a new act;
  `approval.returned` (returned for rework) changes nothing: it is stored as a stale result with a warning, the request stays open and the act stays pending until Work sends `approval.completed` after the rework.
  A redelivery is a stored duplicate. An answer that applies nothing (act no longer pending, annex already settled, contract gone, another document) is stored as `stale` with the reason, never `applied`, and leaves the act untouched.
- Withdraw (`withdrawEquipmentSettlementAct(actUuid)`, `ManageContracts`, contract visible): there is no generic cancel path for this request table (the order cancel sender works on `external_approval_request` by order). So the act is cancelled locally only while its request row is `queued` (or
  absent): the row is completed with outcome `cancelled` and the act state becomes `cancelled`. Once the sender has claimed the row (`sent`, `accepted`) the mutation is refused with `actAlreadySent`; a `failed` row, whatever its http status, is withdrawable and kept as it is (a late `approval.completed` for the then cancelled act is stored stale and applies nothing; at most an orphan approval sits in Work); an act that is not pending is refused with `actNotPending`. It takes the request lock, then the annex lock, the same order as the result handler.
- Failure (`EquipmentSettlementFailureService`, called by the shared sender under the request lock, then the annex lock): a terminal 4xx (Work refused the body, no live approval) sets the request `failed` with the reason in `lastError` and cancels the act (`cancelled`, annex free for a new act and the reserved next-annex number released), idempotent. A failure by retry budget, 5xx or timeout stays `failed` with the act pending (no automatic cancel, Work may have accepted) until the manager withdraws it.
- Work never answers `not-required` for this kind (every route has a step; an initiator-is-approver case still sends `approval.completed`). If it does, the sender does not complete the request as approved: the row becomes `failed` (`httpStatus` 200, reason in `lastError`), an error is logged and the act stays pending until withdrawn (withdraw accepts every failed row).

## Commitment non-fulfilment approvals (`commitment.non-fulfilment`, #539)

Built against Work contract 8.4.0 (live on dev and prod; the request format is unchanged since 8.3.0). The route is a severity ladder of Work's decision table: the shortfall of the worst result below 10 percent is light (the client manager, on his silence the sales head), 10 to below 20 medium (client manager, sales head, on silence the general director), 20 and above heavy (all three mandatory, the director last); mivend sends `participants.manager` always, without it Work starts at the next step, and holds no bound or timer. The approval decides; mivend never cancels or steps down a discount because of it.

- Trigger: the planner task (every 5 minutes, central) files a request for a live commitment whose effective period ended within the last 14 days, whose last
  cut-off (written on the final day of the period by the #538 daily judgement) shows `consumed` below the target, and whose consumption recomputed over the whole period
  (the commitment tracking's own calculation) is still below the target. A period without that final cut-off files nothing.
- Idempotency: one outbox row (`external_commitment_non_fulfilment_request`) per commitment uuid and period end, unique on both and written under the commitment lock;
  a repeated or concurrent run adds nothing, a retry resends the same row with the same `Idempotency-Key`. `documentVersion` counts the commitment's earlier requests.
- Body: `documentId` the commitment uuid, `documentNumber` the commitment number (digits only, at most 18; anything else files nothing and logs a warning),
  `documentUrl` the contract page of the manager portal, `initiator` the counterparty's manager (else the partner's responsible manager; with neither nothing is filed, with a warning), `participants.manager` the counterparty's own manager ERP id (omitted when the counterparty has none, so the route starts at the sales head; the request is still filed), `commitmentNonFulfilment` = `partnerName`, `commitments[]`
  (number, goal text), `results[]` (metric, planned, actual, ratio, state `met|partial|missed`, the same https link) and a fixed English `consequenceNote`.
  Money is in whole minor units; quantity and kilograms are plain numbers. Links are built from `MANAGER_PUBLIC_URL`, never from a fixed host.
- Route: a severity ladder owned by Work (route rows are Work's; mivend sends no severity, Work computes it from `results[].ratio`).
- Freeze (#546): when our own filing POST is answered with an `approvalId`, only the special terms discount given against that commitment
  (registry rows with `contractCommitmentId`, materialized, not stopped; their rules and grants) is frozen: `frozenAt` on the rule set, the grants and the
  registry row. A frozen discount is not read by price calculation, floor coverage or the client terms pages, so the customer is simply not offered it. Nothing
  else of the partner's terms moves. Work has no `approval.started` and no returned outcome for this kind.
- Result: `approval.completed` approved (the shortfall is forgiven) restores the discount; rejected ends it through the same end as an early stop
  (`docs/special-terms-and-marketing.md`, stop reason `commitment-not-fulfilled`, no actor). `approval.cancelled` restores it, unless `payload.supersededBy`
  names a newer approval: then it stays frozen. `approval.returned` changes nothing. The state is stored on the request row (`freezeState`); freeze, restore and
  end run under the commitment lock and then the grant request lock, so redelivery and a repeated filing change nothing twice. The warning phase before the period end is the `commitment.warning` task below.

## Partner credit change approvals (`partner.credit-change`, #471)

The partner amount and term (`Partner.creditLimitAmount`, `creditTermDays`) change only through this kind (`docs/architecture/spm/adr-008-credit.md`, design `docs/architecture/spm/partner-credit-change-design.md`). Same shape as the contract limit change: request record `partner_credit_change_request` (plugin-partners; uuid is the `documentId`, number from `mivend_number_seq_partner_credit_change`, one open request per partner by a partial unique index), outbox row `external_partner_credit_approval_request` (unique `documentUuid` + `documentVersion`), sender task the merged sender tick, result handler, port `PartnerCreditRequestPort` registered on central.

- Body: `approvalType` `partner.credit-change`, `documentId`, `documentNumber`, `documentVersion`, `initiator` (the filing staff member), `currency`, `partnerCreditChange` = `partner {id: partner uuid (max 128), number (max 64), name}`, `creditLimit {current, requested}` (decimal strings, at most 2 decimals), `termDays {current, requested}` (0..36500), `counterparties[]` (`id` ERP id, `name`, `poolAmount` decimal string, `mainContractTermDays`; at most 50) with `counterpartiesTotal` (never below the listed count), `justification` (40..4000). A first figure is sent with the current one as `0.00` / `0`; a figure the request leaves out is sent with equal values and keeps its stored value; a request whose sent figures are all equal is refused at filing (the service answers 400 `partner-credit-change.no-change`). No `participants`, no approver, no threshold, no credit quality: routing is the service's, from the resulting figures through the same table as the contract limit change (nothing grows: 201 not-required, level 1). Published in Work contract 6.18.0 (three levels since 6.39.0); `approval-request.schema.json` carries the entry and `request-cross-rules.ts` the two service constraints, so the body is validated before sending like every other kind (unit test with the published limit cases, int test on the stored outbox body). With the Work contract 6.22.0 it also carries https manager portal links (`MANAGER_PUBLIC_URL`): `partner.url`, `counterparties[].url`, `counterparties[].mainContractUrl`.
- A request the service refuses (a terminal 4xx) returns to its author (`returned`) with the service text, nothing changes (integration test). A not-required answer completes the request as approved at once; an initiator who is the approver of every step is approved at once by the service (the result event is authoritative).
- Caps (partner >= counterparty): a lowered amount below the sum of the counterparties' pools (`poolOf`), or a lowered term below the largest main-contract term, is refused; a raise never is; a first figure is judged like a lowering. A figure is never cleared back to empty (empty or 0 means no credit, prepayment). Only format bounds in mivend (amount up to 2 decimals, term 0..36500 days).
- Apply (`PartnerCreditApplyService`), on `approval.completed` approved: request lock `partner-credit-request:<id>`, then `contract-limit-partner:<partnerId>` (the lock the contract limit apply takes), then the partner row `FOR UPDATE`. Under them a retired partner (`PARTNER_RETIRED`), a stored figure that differs from the request baseline (`BASELINE_CHANGED`, for example a credit-init write) or a level below that now breaks the figure (`CAP_EXCEEDED`) makes the request `stale` and writes nothing; otherwise the figures are saved through the entity (change journal) and one `credit-change` row goes to `partner_structure_log`. Redelivery is idempotent by the event id and the request status.

Three levels in one request (#495, Work contract 6.39.0, optional arrays appended last in `partnerCreditChange`): `counterpartyLines[]` and `contractLines[]`, each at most 200, each line `{id, number (max 64), name (max 200), creditLimit {current, requested}, termDays {current, requested}}`, a contract line also `counterpartyId` (the `id` of its counterparty line). Ids are the ERP ids (a counterparty and a contract are ERP masters); the counterparty `number` is its tax id, else its ERP id. Mivend keeps no stored counterparty figure: the counterparty amount is the pool of its contracts (`poolOf`) and its term the main contract's, so the counterparty lines are derived by the server from the contract lines (current from the database, requested after the contract lines apply); the client sends only the partner figures and the contract lines. Lower never exceeds upper (contract <= counterparty <= partner, amount and days) is judged on our side first and refused with a typed code (below); the body builder is `partner-credit-body.ts` (`counterpartyLines`/`contractLines` are built from the stored request lines). Counterparty lines carry no counterparty id; each contract line names a listed counterparty line; ids are unique per array; the cross rules refuse contract lines without counterparty lines and a request that changes no figure at any level. `contract.credit-change` is unchanged. Details: `docs/architecture/spm/adr-008-credit.md` "Three-level request".

## Mass rebate program approvals (`rebate.program`, contract 6.24.0)

`submitRebateProgram` queues the request in the rebate agreement outbox and shares its sender and result handler; the
`approvalType` of the body tells the two apart (`rebate-document.ts`). Body: `rebate-program-body.ts`, checked before sending
against the pinned schema and cross rules (uuid `documentId`, period order, ascending thresholds, highest rate). Lifecycle
and rules: `docs/rebate.md` "Mass programs".

## Growth rebates (metric `growth`, contract 6.37.0)

A growth agreement is filed like any rebate agreement (`rebate.agreement`, `metric: growth`). The body carries
`rebateAgreement.growth` with `basePeriod` (`year-before` or `previous`, exactly one of it and `base`; mivend never sends
`base` because the base is not known at filing), `baseFixedAfterPeriod: true`, `minimumBase` (minor units, only when set),
the ladder `stepsPercent[] {growthPercent, ratePercent}` (the scale thresholds are whole percents of growth, strictly
ascending, 1 to 20 steps, `growthPercent` 1 to 100000) and `judgedPerInterval: true`, with a Russian `zeroBasePolicy` sentence.
There is no target (the ladder is the goal) and no `agreedBase`. The base is fixed after the period, so `facts.concessionEstimate` and
`approverFacts.plannedEffect` are null (unknown, never zero) and the route goes to the highest level; `facts.maxRatePercent` is
the highest rate of the scale and the ladder (the same list). The local `scale` repeats the ladder with the percent as the
threshold, so the card's scale shows percents where it would show money.

A growth settlement carries the optional `baseFigure {amount, source, dataDate}`: the effective base the interval was judged
against (minor units), a short Russian phrase of the source built in `rebate-words.ts` from the base rule (for example "turnover of the previous period by the sales statistics", never a key) and
the date of the data. Other settlements send none. A recovery of a growth agreement is computed over the stored base of the settled
interval (`docs/rebate-settlement-lines.md`). The local request schema and cross rules mirror the contract: exactly one of
`base` and `basePeriod`, a flag or minimum base only with `basePeriod`, `judgedPerInterval` not false, a target or a ladder,
ascending ladder, and the maximum rate over scale and ladder; a body that breaks them is refused before sending.

## Rebate overlap approvals (removed)

Overlapping rebates are forbidden outright (owner 2026-12-22, `docs/rebate-overlap.md`): mivend no longer files `rebate.overlap` and ignores a result for it; the kind stays in the Work contract.

## Rebate settlement approvals (`rebate.settlement`, contract 6.28.0)

`submitRebateSettlement` queues the request in the rebate agreement outbox (`documentId` settlement uuid,
`documentVersion` the settlement revision, which grows on every change); sender and result handler are shared.
Body: `rebate-settlement-body.ts` (money in minor units, adjustments as one signed sum with their reasons, the bonus
`recipient` as its ERP id and name). Approved
confirms the settlement and queues the ERP `ready` event; rejected, cancelled or a terminally refused request returns it
with the comment. A result for another revision, or a repeated one, changes nothing.

## Reservation term approvals (`reservation.extension`, #357)

Every reservation term a manager types, at order confirmation or as a later end date, is decided by the approvals
service (`docs/reservation-policy.md`, "Manual terms"); mivend holds no threshold. `ReservationTermService`
(plugin-reservation) writes the `reservation_term_request` row (its `uuid` is the `documentId`, `number` is
`<order code>-NN`) and, in the same transaction, one `external_reservation_approval_request` row through
`ReservationTermRequestPort` (unique `(documentUuid, documentVersion)`; a branch instance answers that the service is not
connected). Sender, retry and result routing are the credit-term ones.

Body (contract 3.0.0): `approvalType` `reservation.extension`, `documentId`,
`documentVersion`, `documentNumber`, `initiator` the filing staff member's ERP id, `counterparty {id, name, url?}`,
optional https `documentUrl` (the order), and `reservationExtension`: `customer {id, name}`, `currentExpiry` (omitted for a
first reservation), `requestedDays` (1..365: days added, the typed days for a confirmation), `totalDays` (1..365, not
below `requestedDays`, counted from the first reserve), `prepaid`, optional `justification`, and (contract 8.1.0)
`participants.manager`, the counterparty's ERP manager, sent only when known; the service routes the sales manager by
it. No currency, role or ceiling.

Answers: an automatic approval (`auto: true`, `initiator-is-approver`) counts as accepted and is applied by the result
event that follows; otherwise the service has one approval step at the covering level. A 400 naming
`reservation.total-above-cap` on `reservationExtension.totalDays` (above the director cap) fails the request with
`total-above-cap` and the service's text. An unreachable service is retried for 24 h, then the request is `failed` and can be sent again.

Cancelling the order closes its open request (`ReservationTermCancelService`, on the order state event, with a sweep for a
missed one): the document becomes `cancelled`; a row that never left ends locally, otherwise the sender calls the cancel
endpoint with its own key, retrying like the order cancels, and the service's `approval.cancelled` for that key changes
nothing. The requests appear in the External approvals tab (type `reservation`, order scope) and in the health counts.

Filing needs the staff login's ERP user id. Dev and test seeds link the demo operator with the seed gateway record
`erpUser` (`erpId`, `email`, optional `fullName`), delivered as the ERP user stream message. Test contours have no approvals
service, so their requests stay `submitted`. A seed that needs a reserved order uses the record
`approvedReservationTerm` (`orderCode`, `days`), which applies what an approval would and sends nothing.

## Notification types and the enabling date

Every notification type a plugin sends registers its code with `NotificationTypeSettingService` (plugin `notification`); the
row holds an enabling date. No date means nothing of that type is sent, a date means sent from that day on (server calendar
day). Staff set it in System settings, Notifications (`notificationTypeSettings`, `setNotificationTypeEnabledFrom`, native
`ReadSettings` / `UpdateSettings`, journaled); the screen labels a type by its code from the portal catalogues. The first
types are `territory.unassigned` and `plan.review`, registered by this plugin on a central start; its default is no date, so a fresh
environment sends nothing. The daily planner reads the date under the department lock: a cleared date stops new
revisions and new episodes but does not close open tasks and does not drop requests already queued. Other existing
notification types are not on this scheme yet.

## Range gain task

Kind `territory.range-gain` (contract 2.6.0): one open list per head of the product territories whose saved range misses
products its rules give (`territories-product.md`, "Range gains"). It works like `territory.unassigned` (same episode
table, `taskKind` column, daily pass, sender, close event, notification type `territory.range-gain` that sends nothing
before its start date), with these differences:

- The assignee is the ERP id of the territory head; a head without one is a data error and goes to the top of the
  reporting hierarchy. With no single top either there is no recipient: no task is sent for that territory, and the
  daily pass logs a warning naming it.
- The business key is `range-gain:<assignee>:<episode>`: Work keys tasks by business key, so it must not meet the
  unassigned list of the same person.
- Items are territories (`territoryId` is the territory uuid), with the product count recounted at planning time and up
  to 10 sample names, never more than the count; at most 500 territories.
- `documentUrl` opens the product coverage page; Work refuses (400) a host outside `work.approval.link-hosts.<source>`,
  which leaves the revision `failed` and visible in the approvals health counts.
- A task completed while gains remain is followed by a new episode on the next daily pass.

## Plan review task (#457)

A territory transfer raises the same task (#446): an approved transfer whose day falls before the end of a plan of the
source or target territory, a running period included, while no revision of that plan has been
submitted since and the plan has not dismissed it on its card (`docs/sales-planning.md`; each plan answers for itself). `businessKey` is the transfer uuid, `productTerritoryName` the other territory, `rangeSummary` says how many customers move in or out.

When a product range takes customers' products from the primary territory of a plan that has an approved version, the plan
owner gets one Work task of kind `plan.review` (contract 2.3.0): `POST /api/v1/action-tasks` with `businessKey` = the
`territory_range_change` uuid, `assignee {system: erp, id}` = the ERP user id of the plan owner (the territory head by default),
the department for display, and `planReview {planNumber, territoryName, productTerritoryName, rangeSummary, effectiveDate,
planAmount {amount, currency}, revisionFormUrl}`; no items. `planAmount` is the amount of the top line of the approved
version (the turnover KPI when there is one) in the channel's default currency; `revisionFormUrl` is
`<MANAGER_PUBLIC_URL>/sales-plans/<plan id>` and is left out when that URL is not https (Work answers 400 for a foreign host).

- State and outbox: `external_plan_review_task` (one row per change, plan and owner; revision only grows; pending body; retry
  columns). A scheduled task (central only, every minute) reads, per plan with a newer range change or an open task, the
  pending changes of `SalesPlanRangeAckService` and decides under the lock `plan-review:<change uuid>`; the sender
  (every 15 s) claims rows with `FOR UPDATE SKIP LOCKED` and calls Work with no lock held, the same retry policy and
  deterministic `Idempotency-Key` per business key and revision as the other kinds. A failure never touches the range save,
  which only recorded the change.
- Opening is controlled by the notification type `plan.review` (no enabling date, no new task; a cleared date does not close
  open tasks). Closing is not gated.
- Closing: when the change is no longer pending (a revision that covers it was submitted with its uuid, its acknowledged
  version is approved, or it was dismissed on the plan card as not affecting the plan), the same POST with `closed: true` and the next revision (no `planReview`; outcome `auto-closed`). A
  task Work never received is closed locally. If the plan owner changes while a task is open, the old task is closed and a
  new one opens with business key `<change uuid>:<n>` (n = tasks of that change so far), because Work refuses the same key
  with another assignee; one change that touches several plans likewise gets `<uuid>`, `<uuid>:1`, and so on.
- Close resolution (contract 5.1.0, only mivend closes these tasks): the close request carries `resolution` `revised` (a
  revision of the plan covering the change was submitted or approved), `not-affected` (dismissed; `reason` is the comment,
  1 to 2000 characters) or `reassigned` (the owner changed while the change is still pending); `revised` wins over
  `not-affected`. It is read under the change lock when the closing body is built and then resent unchanged. A close
  for any other cause (the plan was cancelled, the change no longer reaches its members) carries neither field, and
  `reason` is never sent without `resolution`. Transfers are dismissed and closed the same way as range changes.
- Failures have a ceiling: a body Work rejects (a 4xx that resending cannot fix) stays `failed` and visible in the row and the log;
  a transient failure is re-queued by the planner after an hour, at most 3 times (`plannerRequeues`). A closing request that failed is re-queued as it is, never with a new revision. Candidates are plans with an approved version and an unacknowledged change that still reaches their members (the same join as the card), so a covered change costs nothing per pass.
- A covering revision that is later rejected makes the change pending again, but its task row is already closed, so the same owner gets no new task; the card in the portal still lists the change. This is deliberate. Rows that are not idle (queued, sent, failed) are counted in the exchange health like the territory task episodes; the problem list does not name them, so a failed task shows as a count and in the sender's error log.
- `rangeSummary` is English free text built on the server: Work shows it to the owner as is and its contract has no structured alternative. The 100 and 200 character bounds of `planNumber` and the names are mivend's own clip, not Work's (only `rangeSummary` has a documented bound, 2000).
- An `action-task.closed` event of kind `plan.review` (the owner completed it) marks the row closed; a closed task is not
  opened again for the same owner while the change stays pending.

## Partner follow-up task (#471 L-1b)

Kind `partner.followup` (contract 6.21.0, shaped like the commitment decision task): `POST /api/v1/action-tasks`, one task per manager record of a relationship transition that carries a follow-up date.

- Source of truth is the record (`partner_lifecycle_record`); a planner (every minute, central only) derives the task, so a lost pass is healed by the next one. Outbox row `external_partner_followup_task` (business key = the record uuid, revision, pending body, retry columns), sender task claims with `FOR UPDATE SKIP LOCKED`, the call happens with no lock held, the idempotency key is a hash of key and revision: publishing twice has one effect.
- Assignee: one function, `partner-followup-owner.ts`: the partner's responsible manager, else the manager who wrote the record (P3.3 swaps in the effective owner). No ERP id for either means no task and a warning. Work falls back up the chain itself when the id is unknown or inactive.
- Body: `partnerFollowup` with the partner (uuid, number, name), the state and the previous state of the transition and the reason, each as code plus a business title (Russian names; reason titles are a column of the reference table, state titles a label map next to the body builder), the action text and comment joined (up to 2000 characters), `dueDate` = the follow-up date. No `items`, no `documentUrl`.
- Cancel: the same call with `closed: true` and the next revision when the partner's state becomes `recovered`, the partner is merged away, or the record has no follow-up any more; a task Work never received is closed locally without a call. A closed task is never reopened. Records are append-only and never removed.
- Close from Work: event `action-task.closed` with outcome `completed` or `not-needed` marks the task and sets `followUpOutcome` and `followUpClosedAt` on the record; `auto-closed` (our own cancel) closes the task and leaves the record unmarked.
- Not gated by a notification type enabling date; the exchange health counts rows that are not idle.

## Stuck exchange rows task (`exchange.stuck-row`, contract 7.1.0, #525)

Action task `POST /api/v1/action-tasks` for the general director when integration outbox rows (per event type) or inbox rows (per stream) of one type are stuck, by the same rule as the exchange health page (`stuck` of the outbox health, `inboxNeedsAttention` of the stream health).

- Facts come from the exchange health services of `erp-integration`; its scheduled task (every 10 minutes, central only) builds them (`exchange-stuck-facts.ts`) and hands them to `ExchangeStuckTaskService.reconcile` here. `erp-integration` already depends on this plugin, so the dependency points one way.
- Rows live in the shared episode table `external_territory_task_episode` (`taskKind = exchange.stuck-row`, subject `<outbox|inbox>:<name>`), sent by the same sender, revision and retry mechanism as the territory lists; no table of its own.
- One open task per episode: `businessKey = <subjectType>:<name>:<YYYY-MM-DD of the episode start>` (at most 128 characters). A type that has stuck rows after having none starts an episode; a person closing the task (`complete` or `not-needed`) ends it, and the next episode takes a new key. A relapse on the day a task was completed waits for the next day, because Work refuses a key it has already completed.
- Body `exchangeStuckRow`: type, name, stuck count, highest retry count, oldest age in minutes, last error, episode start. `lastError` is cleaned of links, addresses, tokens, secrets and long digit runs and cut to 1000 characters (`sanitizeStuckError`). `documentUrl` is the exchange health page of the manager portal. No assignee and no department.
- An open episode is updated with the next revision only when the count or the error changed, and at most every 30 minutes; retries and age ride along with an update. When no stuck rows of the type remain, the task is closed with `closed: true` and the next revision (auto-closed); a task Work never received is closed locally without a call.
- Not built: an alert per failed reservation order; the unsent order health has its own page and kind and was left out of this slice.

## Trading point changes (#520)

A portal user's edit of an ERP-confirmed trading point is approval `trading-point.change`: `documentId` is the change uuid,
`documentVersion` 1, `initiator` `{system: "mivend", id: <portal user id>}`, `participants.manager` the client's ERP manager,
`tradingPointChange` with the point, the client and only the changed fields. The service decides who approves (the manager or a
sales operator) and escalates; all or nothing.

- A one-minute task writes one request row per pending change (changes pending before the release included), sends it and
  notifies the assigned manager (notification type `trading-point-change`, off until its enabling date is set).
- `approved` applies the proposal and `rejected` or `cancelled` leaves the point unchanged, with the approver's comment.
- A newer edit supersedes the change: the unsent request ends locally, a sent one is cancelled in the service.
- A refused send keeps the change pending and is retried as a new request after an hour.
