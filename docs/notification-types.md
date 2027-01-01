# Notification types

One list of what mivend sends as a notification, who gets it, what triggers it and how it is switched.

## The rule

- Every notification type has an **enabling date** (System settings, Notifications). A date set means the type is sent
  from that day on; no date means nothing of that type is sent. A date in the future holds it until then.
- A type is the notification's `sourceType`. The sending plugin lists its codes with `registerNotificationTypes([...])`
  (a provider), so the settings screen shows them, and sends only through `NotificationSender.send`, which stores
  nothing while the type is not enabled. A type that was never registered is never sent.
- Types that existed before the dates (everything below except the territory types) were given the enabling date
  2026-01-01 by migration, so nothing changed on release. Clearing a date stops new sends; it does not close open ones.
- Labels and descriptions of a type are translated in the manager portal by its code (`notificationSettings.types.<code>`).

## Types

| Code | Plugin | Recipient | Trigger |
| --- | --- | --- | --- |
| `territory.unassigned` | external-approvals | Head of the partner owner in the reporting hierarchy (a Work task, by ERP user id) | Daily: partners without a territory in a channel (#433, #513) |
| `plan.review` | external-approvals | Owner of a territory plan (a Work task, by ERP user id) | A product range took customers' products from the primary territory of a plan with an approved version, until a revision acknowledges it (#457) |
| `contract.signed-copy-block-soon` | external-approvals | The responsible manager of each counterparty with an active customer contract without a confirmed signed scan; a manager who is switched off, or none, goes to the nearest head, else the top (a Work task, by ERP user id) | Daily, from 14 days before the `blockFrom` date of an enabled `contract.signed-copy-required` policy row until that date: one task per recipient and date with the number of contracts, closed when none is left or the date comes (#548) |
| `territory.product-violation` | territories | Head and current assignee of the territories involved | A new product coverage violation after an ERP classification change (#446) |
| `reservation-intervention` | reservation | Staff broadcast | A prepaid reservation expired without release and the order's counterparty has no assigned manager |
| `reservation-erp-owned` | reservation | Staff broadcast | A reservation is active past its deadline while its order is in the ERP |
| `reservation-rejected-release` | reservation | Staff broadcast | A reservation was released after the order stayed rejected by the ERP |
| `reservation-reconciliation` | reservation | Staff broadcast | Reconciliation found a reservation/ERP difference |
| `reservation-refused` | reservation | The order's manager, else a staff broadcast limited to the order's viewers | A reserve was refused for a domain reason (not a multiple of the pack, missing ERP data, order not eligible); one notification per order and reason |
| `order-cancellation` | reservation | Staff broadcast | A cancellation could not be completed or needs attention |
| `erp-reconciliation` | erp-integration | The administrator who started the reconciliation | A new difference found by an ERP reconciliation run |
| `point-confirmation-expired` | erp-integration | Staff broadcast | An order expired while its delivery point is unconfirmed and could not be cancelled |
| `marketing-budget-exhausted` | price-entry | The author of the marketing activity | Its budget is spent, or an order being confirmed does not fit into the rest (#487); once per activity |
| `payment-reconciliation` | acquiring | Staff broadcast | A payment reconciliation found a difference with the ERP |

Staff notices `reservation-refused` and `point-confirmation-expired` store `<order number> <code>` as the first message line (a refused reserve adds its detail lines); the manager portal words title and text in the staff member's language (`utils/reservationNotice.ts`).

## Not under enabling dates

- **Account and security e-mails** (password reset, e-mail verification and change, change notice, two-factor codes and
  recovery, new-device sign-in): the user asked for them or they protect the account; a date must never hold them.
- **The customer notice that an e-mail change is awaiting confirmation** (`email-confirmation`): it is the in-app twin of
  the confirmation e-mail above and follows it.
- **Client notifications** created through the shop API by a signed-in customer (`ClientNotificationService`): user
  input, rate limited, not a system type.
- **Tasks and escalations for people** stay with the external Work service (see `docs/external-approvals.md`).
