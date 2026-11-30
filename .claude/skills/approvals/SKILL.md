---
name: approvals
description: Every approval in mivend (new kinds included) goes through the common external approvals and tasks service; use before adding, changing or discussing any approval, sign-off, confirmation or "agreed by" step.
---

# Approvals go through the common service

**Rule (owner decision).** Every approval, including each new kind, is requested from the common external approvals
and tasks service. Mivend never keeps its own approval, sign-off or "agreed by the manager" step, not even an
intermediate one inside a plugin. Mivend computes the facts, stores the document and its status, and applies the
service's result; the service decides who approves and shows the task.

The legacy `approval-workflow` plugin is not a model for new work and is not used for new kinds. The rule is for new
kinds: the existing order path stays as documented in `docs/external-approvals.md` (`NEEDS_MANAGER_DECISION`: the floor price
and the credit limit are hard bans, there is no manager override, the manager changes or cancels the order; the customer always completes the order, the bans bind only the manager's approval, and a no-manager order is held until a manager is assigned or the order is changed or cancelled) and is not a model to copy; do not "fix" it.

## What mivend owns and what the service owns

| Mivend | The service |
| --- | --- |
| The document, its facts and totals, hard limits | Who approves (route, approver resolution from the organization structure) |
| One request row per submitted document version (outbox) | The task, the card, reminders, SLA |
| Applying the result to the document status | The decision, the mandatory comment on reject/return, cancellation of a superseded request |
| Showing the state and the reason in the portal | Identity of approvers |

For new kinds mivend does not resolve approvers, does not decide who may approve, and has no "approve" button or right.

## Procedure for a new approval kind

1. Read `docs/external-approvals.md` (request flow, responses and retry, result consumer) and the existing kinds.
2. Define the kind with the service team before coding: `approvalType`, one step or several, how the approver is
   resolved (default: the initiator's direct manager from the org structure, the general director when none), the
   body fields, outcomes (`approved`, `rejected`, `returned`, `cancelled`), what a new version of the same document does.
3. Request body (all kinds): `approvalType`, `documentId` (the document uuid), `documentVersion` (its revision),
   `initiator` and `participants.manager` as the ERP user id (the id space of the integration streams), `currency`,
   optional https `documentUrl`, and the kind's own block. This skill describes the agreed target; the shipped sales
   plan body (`docs/external-approvals.md`, "Sales plan approvals") sends `salesPlan` with number, period, basis,
   `department {id, name}` and numeric totals, and moves to `scope {kind, subjectName}` and decimal-string totals of the
   submitted part when per-part submission is built (the doc is updated in that change). Idempotency is keyed by the
   document uuid plus the version.
4. Writing path: an outbox row in the same transaction as the status change, a stable `Idempotency-Key`, no HTTP in
   the user's transaction, retry with backoff, a terminal error returns the document to its author with a reason,
   an unreachable service is a delay and never an error for the user.
5. Result path: the result consumer applies `approval.completed.v1` under the document's lock, ignores a result for
   another version or a document no longer waiting (stored and logged as stale), and is idempotent by the event id.
6. The document status moves only from results. A submit that the service rejects as unknown returns the document to
   its author with the error, so a missing kind on the service side breaks nothing.
7. Update `docs/external-approvals.md` and the document's own doc in the same change.

## Several levels (for example a plan built bottom-up)

Each level submits its own part as its own request with its own `documentId` and version; the service resolves the
approver as the initiator's direct manager, so the chain is formed by who submits what, not by a mivend route.
Statuses of the parts are driven by results only. An approved part is locked in mivend; a returned part goes back to
its author with the approver's comment. A revision of a part with a higher `documentVersion` supersedes the open
request, which the service ends as `cancelled`.

## Tests (see `test-design`)

- Idempotency: publishing the same submit twice gives one request and one external effect.
- Outbox atomicity: the request row and the status change commit together; a crash between send and record retries
  with byte-identical body and the same key.
- Result races: stale version, repeat of a completed request, result before the request is recorded, concurrent
  result and revise under the document lock (concurrent-writer test on real Postgres).
- Service errors: 4xx terminal returns the document with a reason, 5xx/timeouts retry, 401 is visible and retried.
- Never call a real approvals service from automated tests; use the contract fixtures and the mocked client.

## Decisions on record

- One step per submitted part; the approver is the initiator's direct manager, the general director when the
  initiator has none above (the service raises an alert).
- When several direct managers exist, the task goes to the first available one in the stream order.
- Cancel/supersede is built by the service team with the new kind; until it ships, a request of an unknown kind is
  answered with an error and the version returns to its author with that reason (the implemented behaviour).
- Questions from the service team are answered in this skill's "Decisions on record" after the owner decides, so one
  place keeps the contract agreements.
- Sales plan parts (#420): the part (a line and everything below it) is the approved document; `documentId` is the part uuid and
  `documentVersion` its revision. The part number is `<plan number>-<NN of the plan revision>-<ordinal>`. The request row is written in
  the submit transaction through a port the approvals plugin fills, not by an event. The plan version becomes approved when every top
  line has an approved department part. A `cancelled` result for the sent revision returns the part to its author (comment "cancelled by the approvals
  service"); a result for another revision or for a part that is not waiting is ignored; a part returned by a terminal service
  error carries the reason as its comment.
