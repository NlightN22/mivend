# ADR-010: line prices in the order event (design note, not built)

Status: decided 2026-12-21 (owner: mivend is the source of truth for orders, 1C takes prices and discounts from us as final). Contract 0.127.0; the fields are required (the event is the full document snapshot, owner 2026-12-21); mivend always sends them, no switch. An old consumer ignores them and 1C keeps today's behaviour until its handlers use them.

## Problem

`order.confirmed` (`OrderSubmitted`) carries per line only `productId`, `quantity`, `priceTypeId`, `unitId`, `lineUuid`
and the order's `totalWithTax`. The Integration Service passes the first four on and drops the rest; 1C reprices the
order itself (price type of the first line, its price register at load time, its own automatic discounts) and refills it
on every change. A benefit that exists only here (marketing activity, special terms, gift, bundle) is therefore shown to
the customer and not invoiced. Source: the Integration Service session and the 1C audit, read from code, not run live.

## Our side

Additive optional fields of `OrderSubmittedLine`, minor units of `currencyCode`, set only when every line of the order has
them (an order is either fully priced by us or not at all):

| Field | Meaning |
| --- | --- |
| `unitPriceWithTax` | price of one ordered unit (a pack when `unitId` is set) after every benefit, VAT included, rounded half up |
| `lineAmountWithTax` | amount of the line, VAT included; the authority: the order total is the sum of the lines plus shipping |
| `taxRatePercent` | VAT rate of the line |
| `lineTaxAmount` | VAT contained in `lineAmountWithTax` |
| `lineDiscountAmountWithTax` | informational: catalog list amount of the line minus `lineAmountWithTax`, never negative |

Order level: optional `shippingWithTax` (zero today). The contract text holds the validity rules (all lines or none, mixed order rejected as invalid, amount already net of discounts).

Rounding: the line amount is computed once per line (as the order does today) and is never recomputed from the unit
price; the unit price is its quotient rounded half up, informational for 1C. A gift or bundle is already a lower line
amount (ADR-010 mechanics), so it needs no field of its own. `linePriceWithTax` is the line at the unit price resolved before promotions, so the discount covers promotions and special terms, not the customer's price type. It is sent as the informational `lineDiscountAmountWithTax`; the trace stays here.

Same fields on every re-send after an order change. Absent fields mean "price as today", so the change is
forward-compatible; the version is a minor bump of event-contracts, published by us after the Integration Service has
agreed the shape (skill publish-own-contract).

## Integration Service and 1C (their side, for the record)

The Integration Service adds the fields to the command DTO and mapping; both 1C handlers (create, change) take the line
price and amount as given instead of the register price when the fields are present. Without the 1C change the fields
have no effect.

## Decided

The owner decided (2026-12-21): the portal price wins, 1C takes it as final. Today's rule "1C wins on a mismatch" (#114)
no longer applies to orders that carry line prices.
