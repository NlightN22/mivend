# Reservation policy

One source for how long stock stays held and who may lengthen it. Decided 2026-12-02. Code: `packages/plugins/reservation/src`.

## What holds stock, and for how long

| Kind (`creationMethod`) | Started by | Duration | Ceiling applies |
| --- | --- | --- | --- |
| `soft-hold` | An order waiting for an external approval or a manual confirmation term (`soft-reservation.service.ts`) | 4 days: `ReservationSettings.softReservationMinutes()`, default `DEFAULT_SOFT_RESERVATION_MINUTES` (`types.ts`) | No: it is internal (`status = 'soft'`), never sent to the ERP, released when the real reserve is made |
| `manual` | A manager's `confirmOrder`, applied when the approvals service approves the typed term | The days the manager types | No: the approvals service decides |
| `auto-trust-rule` | The placement route `erp-now`, or `autoReserveOnPlacement` | `placement.reserveDays` (branch `prepaymentReserveDays`), else `defaultReservationDays` (3) | Yes, cut to it |
| `auto-prepaid` | A settled card payment (`after-payment` route) | `DEFAULT_PREPAID_RESERVATION_TTL_DAYS = 30` | Yes, cut to it |
| `external-approval` | An approved external approval | `defaultReservationDays` (3) | No, left as is |

Before an order is confirmed nothing but the soft hold holds stock, whatever the payment form. An order with no active
reserve, no settled payment, no ERP id, not external and with no open approval or term request (queued in
`AWAITING_CONFIRMATION`, or `FAILED`, or `RELEASED`) is cancelled when its wait term has run out, counted from placement
(`held-order-expiry.service.ts`, reason `held-order-expired`):

| Order | Term | Source |
| --- | --- | --- |
| Reserve failed for missing ERP export data (`ERP_EXPORT_DATA_MISSING`) | 7 days | plugin option `exportDataMissingWaitDays` |
| Placement route `erp-now` | `placement.reserveDays` (branch `prepaymentReserveDays`) | the placement |
| Everything else: manager queue, failed or released reserve, never-paid card | `defaultReservationDays` (3) | plugin option |

Paid or prepaid orders are never cancelled automatically. The customer is warned once, `cancelWarningDays` (1) before the
cancel (`order-cancel-warning`, `HeldOrderWarningService`; the type is seeded enabled by a migration, and the tick counts a warning only when a notification row was stored). `orderWaitTerms` (`order-wait-terms.ts`) is the one pure
function that states these terms; the order card reads it as `Order.waitTerms` (the "i" next to the status) and lists every
term with its source and what it depends on, so the sweep and the card cannot disagree.

The `soft-hold` lasts 4 days while the decision is awaited, then it is removed and the order stays waiting without
stock. It ends earlier on approval, rejection, return, cancel or edit. While it lives, no sweep cancels an order in an
open approval or term wait (`open-approval-hold.ts`).

## Automatic ceiling

Bounds automatic reserves only (`auto-trust-rule`, `auto-prepaid`), never a person's term:

- Not prepaid: `BranchSettings.deferredMaxReservationDays`, default 14 (`DEFAULT_DEFERRED_MAX_RESERVATION_DAYS`, `shared/src/paymentPolicy.ts`).
- Prepaid: `BranchSettings.prepaymentMaxReservationDays`, default 180 (`DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS`).
- Settings come from `BranchSettingsService.resolveEffective` for the order's branch (`ReservationDaysCeilingService.clampDays`).
- "Prepaid" is the determination the order send guard uses: settled payments cover `totalWithTax`
  (`OrderPaymentGuardService.isPrepaid`, `external-approvals`). `plugin-reservation` reaches it through `OrderPrepaidPortRegistry`
  (`order-prepaid.port.ts`), filled by `OrderPrepaidAdapter`; with no port registered the order is not prepaid.

## Manual terms (#357)

Mivend holds no threshold, role ceiling or approver for a term a person chooses: every one is the approvals service kind
`reservation.extension` (`docs/external-approvals.md`). Both cases file a `reservation_term_request`
(`plugin-reservation/src/term`) and change nothing until the result:

| Action | Right | Checked at filing | On approval |
| --- | --- | --- | --- |
| `confirmOrder(orderId, reservationDays, justification)` | `ConfirmOrder`, order scope | the gates of `reserveOrder` (approval state, eligibility, check holds, pack size, ERP export data) | `reserveOrder(..., 'manual')` with the typed days; an order reserved meanwhile is only lengthened; while the order waits for another approval the approved term is kept (`awaiting-other-approval`) and the release of that approval reserves with its days; a manual release withdraws it |
| `extendOrderReservation(orderId, newEndDate, justification)` | `UpdateOrder`, order scope | an active reservation; the date after today and after the current end; a reason | the active rows end at the date, `interventionFlaggedAt` is cleared |

- An order that already holds an automatic reserve is confirmed without a request: only the staff-confirmation stamp is set.
- One open request per order; a login without an ERP user id cannot file.
- The new end keeps the time of day of the current one; dates are the server's calendar days.
- `totalDays` is the length after the change counted from the order's first reserve (release and re-reserve included, the
  soft hold excluded). The only local bound is the contract's wire limit of 365; Work's own cap comes back as a failed
  request (`total-above-cap`).
- Statuses: `submitted`, `approved` (with `applyOutcome`: `applied`, `order-cancelled`, `no-active-reservation`,
  `already-longer`, `date-passed`, `reserve-refused`), `rejected`, `returned`, `cancelled`, `failed` (`failureCode`
  `delivery`, `rejected-body`, `total-above-cap`). A failed request, the cap refusal excepted, is sent again by
  `resendReservationTermRequest` as the next version.
- Applying runs under the `reserve-order:<orderId>` lock and only moves a `submitted` request of the same version, so a
  redelivered result applies once. Filing and applying write order history notes; the request row is journaled with the actor.
- A manual release (`releaseOrderReservation`) withdraws the order's open request: the document becomes `cancelled`, the
  approvals service is asked to cancel it, and a late approval changes nothing.
- A confirmation approved after an earlier reserve of the order is cut so that the total from the first reserve does not
  exceed the approved `totalDays`; with no days left it ends as `date-passed`.
- While a confirmation request waits, the order holds its free stock with the `soft-hold` (4 days); every decision on the
  request releases it, unless the order meanwhile waits for another approval. Taking the hold never fails the filing.
- A waiting approved term is applied only by a release of the other approval: if an order edit makes that approval no
  longer required, or it fails and is never approved, the term keeps waiting until a new staff confirmation or a manual
  release supersedes it. A term sent by the ERP for an unreserved order that waits for an approval is refused, retried
  and may be dead-lettered.
- While an extension request waits, a non-prepaid reserve that runs out is not expired for
  `pendingExtensionGraceDays` (3) after its end; a decision or the end of that period returns it to the usual sweep.
- The expiry notifications are keyed by reservation and end date, so a lengthened reserve is announced again.

## Safety valve and reminders (decided 2026-12-05, implemented)

Code: `plugin-reservation/src/reminders`; it runs in the `reservation-expiry` task after the expiry sweep. Periods are
`ReservationSettings.endReminderDays()` (3) and `prepaidReleaseAfterEndDays()` (14).

- A non-prepaid reserve is already bounded by its end date; the pending-extension wait above is the only delay.
- Prepaid safety valve: when every active reserve of an order with an `auto-prepaid` one ended 14 days ago, only the
  reserve is released, through the manual release path (an open term request is withdrawn). The order and the money
  stay; the order's manager is told to reserve again or refund. Orders the ERP owns (external, registered, in progress
  or shipped; the same decision as the reserve deadline) are left to the ERP.
- End reminders: every active reserve, whatever its length, within 3 days before its end. Ended reserves still held are
  reported to the manager's head. Shipped orders and orders with a `submitted` extension request are skipped in both.
- The manager is the order counterparty's assigned manager. The head comes from the reporting hierarchy
  (`ReportingHierarchyService.heads`): the nearest heads who have an administrator. With no manager there is no end
  reminder (it is sent once one is assigned); with no manager at the prepaid release only a server warning is logged.
- One portal notification per recipient, kind and day (`reservation-ending-digest`, `reservation-overdue-digest`,
  `reservation-prepaid-release-digest`); entries found later that day rewrite it with the whole list. The message is
  `<order number> <end day>` lines, worded in ru/en by the manager portal.
- `reservation_reminder` keeps what was told, unique per reserve, kind, end date and recipient: no repeat for the same
  end date, a lengthened reserve is announced again.
- The customer gets no end reminder, only `reservation-released` after an automatic release: expiry (cancel or return
  to the confirmation queue), held-order and point-confirmation expiry that held stock, ERP rejection timeout, the
  prepaid valve. Manual releases and requested cancellations send nothing.
- At its end a prepaid reserve sends the staff broadcast `reservation-intervention` only when the order has no manager
  (as defined above: an administrator who is not deleted); a managed order is covered by the reminders. Either way the
  reserve is marked (`interventionFlaggedAt`) and not looked at again until its end date changes: a manager removed
  later brings no broadcast, one assigned later only gets what the reminders and the valve still send. A failed manager
  lookup or send leaves the reserve unmarked for the next sweep.
- These are local notifications, not tasks; each type has its own enabling date (the migration enables the new ones).

## Removed

`Order.reservationDays` (custom field, column `customFieldsReservationdays`) decided nothing and is dropped (migration
`1791700200000-drop-order-reservation-days.ts`). The `confirmOrder(orderId, reservationDays)` argument is the days a manager
chooses, not an order field. The per-role limit (`manager.reservation-extension-days`, table `reservation_extension_limit`),
the `extend-reservation` stage and the refusal above the ceiling are removed (migration `1791701300000`). An order with no reserve rows is sent to the ERP with `reserveUntil` = now + `defaultReservationDays`.
