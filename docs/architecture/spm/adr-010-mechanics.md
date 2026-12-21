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
| Fixed price | built: special terms and marketing activity (a price per unit for chosen products or a product group; open mechanic list, not in a mechanism template yet) |
| Fixed amount | in progress |
| Total discount from the price list | planned |
| Volume or threshold discount (ladder) | built: marketing activity and mechanism template |
| Rebate with a threshold scale | built (single threshold goal) |
| Rebate on growth, assortment, frequency, structure, payment discipline | planned; growth base fixed after the period, no overlap with a turnover rebate on the same goods without a separate approval (owner, 2026-12-15) |
| Progressive rebate scale | planned |
| Buy X get Y, gift | built: marketing activity (below) |
| Bundle | built: marketing activity, one percent on the parts (below) |
| Free delivery | postponed by owner 2026-12-21: the portal keeps only the free-delivery mode, tariffs belong to a logistics service, free delivery by sum or volume is retail (if ever, a very simple model) |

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
- **Free delivery.** Postponed by owner 2026-12-21: the portal keeps only the free-delivery mode, tariffs belong to a logistics
  service; free delivery by sum or volume is retail and, if ever built, a very simple model. Not built.
- **Portal-only benefits reach 1C** (owner 2026-12-21): the order event carries final line prices, discounts and the line
  amount (event-contracts 0.127.0, `adr-010-line-price-contract.md`), and 1C takes them as given, so a gift is invoiced as
  the order shows it. The code always sends them (no switch); an old consumer ignores them, so 1C behaves as before until it uses them.
- **Storage (built).** The activity has `kind` `gift` or `bundle` and the mechanic in `mechanics` (product ids, quantities, and for a
  bundle the percent); the grant request payload carries the same. The settled approval writes the rules like ladder steps, with
  `benefitType` `gift` or `bundle` and the products' ERP ids: a gift is one rule (`triggerProductErpId`, `triggerQuantity`,
  `giftProductErpId`, `giftQuantity`, percent 100 for the approval route: approval thresholds see 100, not the real money; the budget counts the real spend), a bundle is one rule per part (`triggerProductErpId`,
  `triggerQuantity`, the shared percent), the first keeping the document's rule id and the others `:part-N` with `parentRuleId`.
  No migration. Both are price benefits: read for every price type, never a percent source, scoped by the grant.
- **Evaluation (built).** Counted quantities are the order's line quantities, as for the promo triggers. A gift gives
  `min(giftQuantity, ordered gift quantity, line quantity)` free units: the unit price is the customer's price after the decided
  percent, times the paying units over the line quantity, rounded up. A bundle applies to a part's line when every part has
  its minimum; its price is the percent off the base price. Both compete with the other price benefits by the resulting price
  and are then under the cap, the floor and the budget like any discount; the trace shows the rule and, when not met, the
  quantity missing.
