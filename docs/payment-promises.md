# Payment promises (issue #449)

Status: designed, not built. Owner decision 2026-12-20: a payment promise is a **record of work on overdue
debt**. It has no effect on credit holds or any control; a signed file is optional.

## What it is

A manager records that a counterparty promised to pay overdue shipment documents by a date. The record feeds a
worklist, a task on a broken promise and, later, the history shown to an approver. Overdue debt itself can appear
without any order, so the trigger is the debt, not an order or the credit limit control.

## Entity

`payment_promise` (uuid, numeric number per `docs/identifiers.md`): counterparty, partner (denormalised current
link, for the partner summary), recording manager, promised date, promised amount (minor units), currency, status,
replaced-by uuid, note, optional file (private object-store bucket), closed at, paid amount, last payment date.
Child `payment_promise_document`: the overdue shipment document (ERP id, number, date, due date) and its open
amount at recording.

Statuses: `active`, `kept`, `partly_kept`, `broken`, `cancelled`, `replaced`. One active promise per document; a
new one replaces the old (status `replaced`, linked), nothing is deleted.

## Automatic close

A daily central task reads the ERP payment facts on the documents. Promised date plus 2 days of tolerance: all
paid gives `kept`, part paid gives `partly_kept`, too little gives `broken`. A later payment never reopens a broken
promise. Every transition is journaled; a repeat run changes nothing (status guard under the row lock).

## Scope and rights

Recorded per counterparty, summarised per partner (ADR-008). Read follows the counterparty read right and the
hierarchy scope; the partner summary follows `ReadPartners`. New right `ManagePaymentPromises` records, cancels
and replaces.

## Worklist and notifications

Manager registry with the standard table: no promise, due soon (3 days or less), broken; partner summary (overdue,
promised, kept rate). A broken promise creates an action task for the client manager in the external work service
and a repeat of the same counterparty escalates to the head there. Nothing goes to the customer.

## Approvals

Limit-increase and over-limit approvals show the promise history: open promises with documents and dates, a
12-month summary (made, kept, partly, broken, amounts) and the latest 10 broken ones with promised and actual
payment dates. The request schema is closed, so this needs a contract change with the approvals service; until
then the same text is the start of the justification.

## Slices

1. Entity, migration, record/cancel/replace, tests. 2. Auto-close task and worklist query. 3. Manager UI (card tab
and worklist). 4. Work task for broken promises (after the contract). 5. History in approvals (after the contract).

Measure the weekly volume of overdue cases on real data before and after the release; no volume-driven limits.
