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
| Buy X get Y, gift | planned |
| Bundle | planned |
| Free delivery | planned |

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
