# Reservation policy

One source for how long stock stays held and who may lengthen it. Decided 2026-12-02. Code: `packages/plugins/reservation/src`.

## What holds stock, and for how long

| Kind (`creationMethod`) | Started by | Duration | Ceiling applies |
| --- | --- | --- | --- |
| `soft-hold` | An order waiting for an external approval or a manual confirmation term (`soft-reservation.service.ts`) | 1 hour: `ReservationSettings.softReservationMinutes()`, default `DEFAULT_SOFT_RESERVATION_MINUTES = 60` (`types.ts`) | No: it is internal (`status = 'soft'`), never sent to the ERP, released when the real reserve is made |
| `manual` | A manager's `confirmOrder`, applied when the approvals service approves the typed term | The days the manager types | No: the approvals service decides |
| `auto-trust-rule` | The placement route `erp-now`, or `autoReserveOnPlacement` | `placement.reserveDays` (branch `prepaymentReserveDays`), else `defaultReservationDays` (3) | Yes, cut to it |
| `auto-prepaid` | A settled card payment (`after-payment` route) | `DEFAULT_PREPAID_RESERVATION_TTL_DAYS = 30` | Yes, cut to it |
| `external-approval` | An approved external approval | `defaultReservationDays` (3) | No, left as is |

Before an order is confirmed nothing but the soft hold holds stock, whatever the payment form. An order in the manager queue
(`AWAITING_CONFIRMATION`) holds no stock and is cancelled after `defaultReservationDays` from placement
(`held-order-expiry.service.ts`), unless a manual term request of the order is waiting for its decision.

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
| `confirmOrder(orderId, reservationDays, justification)` | `ConfirmOrder`, order scope | the gates of `reserveOrder` (approval state, eligibility, check holds, pack size, ERP export data) | `reserveOrder(..., 'manual')` with the typed days; an order reserved meanwhile is only lengthened |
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
- While a confirmation request waits, the order holds its free stock with the `soft-hold` (1 hour); every decision on the
  request releases it, unless the order meanwhile waits for another approval. Taking the hold never fails the filing.
- While an extension request waits, a non-prepaid reserve that runs out is not expired for
  `pendingExtensionGraceDays` (3) after its end; a decision or the end of that period returns it to the usual sweep.
- The expiry notifications are keyed by reservation and end date, so a lengthened reserve is announced again.

## Safety valve and reminders (decided 2026-12-05, not implemented yet)

- A non-prepaid reserve is already bounded by its end date; the pending-extension wait above is the only delay.
- Prepaid safety valve: 14 days after the end only the reserve is released; the order and the money stay, and the
  order's manager is told to reserve again or refund. Orders the ERP owns are left to the ERP.
- End reminders: every reserve, whatever its length, 3 days before the end; shipped orders and orders with an open
  extension are skipped.
- Recipient: the order's manager; the manager's head only once the end has passed and the reserve is still held.
- One digest list per manager per day as portal notifications, never one per order; tasks, if ever needed, only
  through the approvals and tasks service.
- The customer gets no end reminder, only a message that the reserve has been released.

## Removed

`Order.reservationDays` (custom field, column `customFieldsReservationdays`) decided nothing and is dropped (migration
`1791700200000-drop-order-reservation-days.ts`). The `confirmOrder(orderId, reservationDays)` argument is the days a manager
chooses, not an order field. The per-role limit (`manager.reservation-extension-days`, table `reservation_extension_limit`),
the `extend-reservation` stage and the refusal above the ceiling are removed (migration `1791701300000`). An order with no reserve rows is sent to the ERP with `reserveUntil` = now + `defaultReservationDays`.
