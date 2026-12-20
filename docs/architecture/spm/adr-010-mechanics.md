# ADR-010: benefit mechanics

Catalogue of the mechanics named in [ADR-010](adr-010-commercial-terms.md). A mechanic is how a benefit is
calculated; a document is where it is agreed; a template limits what a document may fill in. Update the state
column in the change that moves it.

## Documents that carry mechanics

| Document | When the benefit appears |
| --- | --- |
| Special commercial terms | in the order price |
| Marketing activity | in the order price; a mass rebate inside it reuses the rebate rules |
| Individual rebate agreement, mass rebate program | after the period, as a settlement |
| Operative discount (in the order) | in the order price |

## Mechanics and their state (2026-12-14)

| Mechanic | State |
| --- | --- |
| Discount percent | built |
| Markup (negative percent) | in progress |
| Fixed price, fixed amount | in progress |
| Total discount from the price list | planned |
| Volume or threshold discount (ladder) | built: marketing activity and mechanism template |
| Rebate with a threshold scale | built (single threshold goal) |
| Rebate on growth, assortment, frequency, structure, payment discipline | planned; growth base fixed after the period, no overlap with a turnover rebate on the same goods without a separate approval (owner, 2026-12-15) |
| Progressive rebate scale | planned |
| Buy X get Y, gift | decided 2026-12-20 (below), not built |
| Bundle | decided 2026-12-20 (below), not built |
| Free delivery | decided 2026-12-20: nothing to waive until a freight method has a price (below) |

A promo code is an activation condition, personal/territory/segment is scope, a sale is a template: none is a mechanic.

## The ladder

A step is a threshold by weight or by amount for a product property (brand, category) within one order, with a
percent; the highest reached step wins and then competes with the other benefits of the price
([docs/pricing.md](../../pricing.md), "Volume/weight-tiered discounts"). The same calculation serves every
document that offers the ladder; a second one is not allowed. It differs from the rebate scale, which counts a
period and pays afterwards.

A marketing activity stores the ladder as its mechanic; the settled approval writes one `DiscountRule` per step
(`minWeightKg` or `minAmount`), the top step keeping the request's rule id and the only `DiscountGrant`, the lower
steps pointing at it (`parentRuleId`, ids `<rule id>:step-N`). Stop ends all of them; publication only controls what
the customer is shown.

## Gift, bundle and free delivery (decided 2026-12-20, to be confirmed by the owner)

Chosen by the lead session as the simplest option that needs no contract change; recorded for the owner's list.

- **Representation in the order.** A benefit is always a lower price of lines that are in the order, never a new line and
  never a zero-price line. The customer puts the gift product in the cart; the mechanic makes the free units cheaper
  through the existing per-unit adjustment of `OrderDiscountService`. So there is no extra stock reservation, no line the
  customer did not add, and the decision trace, the floor and the budget see the benefit like any discount.
- **Gift (buy X get Y).** When the quantity of the trigger goods is reached, `n` units of the gift goods are free; the
  line's unit adjustment is the free amount divided over the line quantity, rounded in the shop's favour by at most one
  minor unit per unit.
- **Bundle.** A set of goods with minimum quantities and one percent on the units of those lines when every part is
  present. A fixed set price is not built.
- **Free delivery.** Both shipping methods are zero-rate today, so there is nothing to waive. It is built only once a freight
  method has a price: then it is a condition that sets the shipping line to zero, with the same trace and budget rules.
- **Known gap for every portal-only benefit.** The order event carries no price or discount per line and 1C reprices the
  order itself (first line's price type, its own register and automatic discounts), so a benefit that exists only here, a
  marketing activity, special terms and these mechanics alike, is shown to the customer but not carried into 1C; a gift
  would be invoiced at full price. Fixing it needs per-line price fields in the order contract, the Integration Service
  mapping and both 1C handlers; asked of the owner by the Integration Service session, nothing is published.
