# Product selection (#460)

One answer to "which products" for KPI slice sets and territory ranges. Status of every part is in the table below;
anything marked **planned** is a decision, not code.

| Part | Status |
| --- | --- |
| Territory ranges and controlled ranges as product rules (`docs/territories-product.md`) | implemented |
| Shared rule shape, validation, evaluation and versioning in `packages/shared/src/product-selection` | implemented, used by territories |
| The same code path used by KPI slice sets (evaluation, validation, versioning, preview list, rule editor) | implemented |
| Product rules on KPI product slice sets (dimension `product`) | implemented |
| Plans freeze rules instead of member ids (product sets) | implemented |
| Brand and product group member lists converted to product rules | planned, with the compiler |
| Compiler to nothing, conditions or ids; fact requests with conditions | planned |
| Single slice set read `salesSliceSet(id \| code)` | implemented |

Implemented today: a KPI slice set is either a dated member list of one dimension, frozen as ids per month, or a
`product` set of dated rules, frozen as rules (`docs/sales-planning.md`). A product set has no fact yet; brand and
product group lists keep their fact until the compiler exists, so they are not converted before it. Territory facts
reach analytics as product id lists.

## Target model

- **Shape.** The territory product rule: `exclude` flag, `validFrom`, optional `validTo`, one filter. Conditions inside a
  rule are ANDed; rules are ORed; the selection is the included periods minus the excluded periods per product.
- **One code path.** One shared type, validation, Postgres evaluation, preview, versioning (close and open, never edit
  in place) and limits. A second evaluator or a second rule editor is a defect.
- **Separate owner tables.** Territory rules, controlled range rules and slice set rules keep their own tables with the
  same shape: owners differ in rights, locks, journal and invariants (only territories need uniqueness).
- **KPI slice sets.** Product dimensions (brand, product group) become product rules; a product slice of a KPI refers to
  such a rule set. Non-product dimensions (customer group, price type, organization) stay member lists.
- **Frozen plans.** A plan version stores the rules valid in its period, not the product ids they match, so a later rule
  edit never changes it. Products that newly match a frozen rule do count: the definition is frozen, not the catalogue.

## Compiler (planned)

One compiler turns the rules of a period segment into exactly one of:

- **nothing**: the selection is empty; no call is made and the reason is reported, never a zero from an unfiltered call;
- **conditions**: what analytics filters on its side;
- **ids**: the effective product ids, for what analytics cannot take (a name part, single products, a rule shape that is
  not one condition or its complement).

It fails closed. An include condition that cannot be resolved (an unknown brand, group or property mapping, an empty
list) never turns into an empty condition: in the analytics contract an empty condition means all lines. If the
selection cannot be expressed exactly, it goes as ids; if ids exceed the limits, the answer is `TOO_LARGE`.

**Territory facts.** The saved materialized range (`territory_product_range`) is what responsibility and uniqueness are
based on, and reclassification never rewrites it. Conditions are sent only while re-evaluating the rules gives the same
set as the saved range for the segment; otherwise the fact is requested by the ids of the saved range.

## What analytics can take

Checked against analytics contracts v0.13.1; the pin is now v0.15.0, and v0.14.1 adds slice include and exclude
conditions and the missing property and product id filters, not yet used here. Mivend's proto copy of
the slices call (`order-slices.proto.ts`) is v0.13.1: the client carries property conditions, no consumer sends them.

- `GetOrderTurnoverBySlices`: product ids, manufacturers, manufacturer groups, product categories, and since v0.13.0
  `property_filters` keyed by the ERP property id (value ids, text contains, number range, boolean; at most 50 entries).
  OR inside a list or for entries of one property, AND between them. No name part.
- A slice holds **one condition or its complement** (`negate_condition`). It cannot express a union of different rules or
  include minus exclude; summing overlapping slices double counts.
- `GetGrossProfit` has manufacturer, manufacturer group and category filters, but **no property and no product id filters**.
- `GetOrderTurnover` has product id, manufacturer, group and category filters, and **no property filters**.
- Mivend rules name facet values and collections; the compiler needs a mapping to ERP property, value and category ids.
  A collection that is not an ERP category has no condition form.

## Stages

1. Model and documents; single slice set read (done).
2. KPI slice sets on the shared rules; plans freeze rules (done, as a new `product` set dimension).
3. Fact requests with conditions through the compiler; update the proto copy.
4. Remove the id-list limits where conditions replace the lists.
