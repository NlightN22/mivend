# Reservation policy

One source for how long stock stays held and who may lengthen it. Decided 2026-12-02. Code: `packages/plugins/reservation/src`.

## What holds stock, and for how long

| Kind (`creationMethod`) | Started by | Duration | Ceiling applies |
| --- | --- | --- | --- |
| `soft-hold` | An order waiting for an external approval (`soft-reservation.service.ts`) | 1 hour: `ReservationSettings.softReservationMinutes()`, default `DEFAULT_SOFT_RESERVATION_MINUTES = 60` (`types.ts`) | No: it is internal (`status = 'soft'`), never sent to the ERP, released when the real reserve is made |
| `manual` | A manager's `confirmOrder` | The days the manager types | Yes, refused above it |
| `auto-trust-rule` | The placement route `erp-now`, or `autoReserveOnPlacement` | `placement.reserveDays` (branch `prepaymentReserveDays`), else `defaultReservationDays` (3) | Yes, cut to it |
| `auto-prepaid` | A settled card payment (`after-payment` route) | `DEFAULT_PREPAID_RESERVATION_TTL_DAYS = 30` | Yes, cut to it |
| `external-approval` | An approved external approval | `defaultReservationDays` (3) | No, left as is |

Before an order is confirmed nothing but the soft hold holds stock, whatever the payment form. An order in the manager queue
(`AWAITING_CONFIRMATION`) holds no stock and is cancelled after `defaultReservationDays` from placement
(`held-order-expiry.service.ts`).

## The ceiling

The longest a reservation may last once it is confirmed depends on whether the order is prepaid, not on who reserves:

- Not prepaid: `BranchSettings.deferredMaxReservationDays`, default 14 (`DEFAULT_DEFERRED_MAX_RESERVATION_DAYS`, `shared/src/paymentPolicy.ts`).
- Prepaid: `BranchSettings.prepaymentMaxReservationDays`, default 180 (`DEFAULT_PREPAYMENT_MAX_RESERVATION_DAYS`).
- Settings come from `BranchSettingsService.resolveEffective` for the order's branch; defaults when none (`reservation-days-ceiling.ts`, `ceilingFor`).
- "Prepaid" is the determination the order send guard uses: settled payments cover `totalWithTax`
  (`OrderPaymentGuardService.isPrepaid`, `external-approvals`). `plugin-reservation` reaches it through `OrderPrepaidPortRegistry`
  (`order-prepaid.port.ts`), filled by `OrderPrepaidAdapter`; with no port registered the order is not prepaid (the stricter ceiling).
  The customer's credit terms play no part: an unpaid order, including a prepayment customer's, has the 14-day ceiling until its payment is settled.
- The ceiling is a control with a consequence ("refuse" for a person, "cut" for the system), kept in one place
  (`ReservationDaysCeilingService`), not in each caller.

## What is checked where

| Action | Check | Consequence |
| --- | --- | --- |
| `confirmOrder` (`manual`) | `assertReservable` in `ReservationService.reserveOrder`, under the `reserve-order:<id>` lock | `RESERVATION_CEILING_EXCEEDED` (a GraphQL error code, the manager portal shows a ru/en text); nothing reserved |
| Automatic reserve (`auto-trust-rule`, `auto-prepaid`) | `clampDays` in `reserveOrder`, same lock | The TTL is cut to the ceiling; the reserve is still made |
| `external-approval`, `soft-hold` | None | Own duration |
| `extendOrderReservation` | `assertExtendable` in `ReservationExtensionService`, under the lock, against the total from the original reservation (`expiresAt` + added days - `createdAt`, every active row) | `RESERVATION_CEILING_EXCEEDED` (a GraphQL error code); the manager portal shows a ru/en text that a longer extension needs an approval requested through the approvals service |

Extension past the ceiling will go through the external approvals service as its own approval kind (the chain is not decided);
no request is created today, so the refusal says only that the reservation cannot exceed the ceiling. The per-role limit on extra days (`manager.reservation-extension-days` check) is separate and
applies before the ceiling. The manager card shows the ceiling as a hint (`orderReservationCeiling`).

Prepayment is read inside the reserve lock but payments are not locked by it: a payment settled a moment later does not shorten or
lengthen a reserve already written; the next extension reads the new state.

## Removed

`Order.reservationDays` (custom field, column `customFieldsReservationdays`) decided nothing and is dropped (migration
`1791700200000-drop-order-reservation-days.ts`). The `confirmOrder(orderId, reservationDays)` argument is the days a manager
chooses, not an order field. An order with no reserve rows is sent to the ERP with `reserveUntil` = now + `defaultReservationDays`.
