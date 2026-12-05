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
| Compiler to nothing or conditions (ids where no condition is exact) | implemented |
| Fact of product sets: customer lines and territory plans, orders and sales basis | implemented |
| Fact of product sets on manager and department lines of a plan without a territory | implemented ("Manager figures") |
| Brand and product group member lists converted to product rules | not converted: facts would change (below) |
| Territory ranges sent as conditions while the saved rules still give the saved range | implemented |
| Single slice set read `salesSliceSet(id \| code)` | implemented |

A KPI slice set is either a dated member list of one dimension, frozen as ids per month, or a `product` set of dated
rules, frozen as rules (`docs/sales-planning.md`). Brand and product group lists keep their own fact and are not
converted.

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

## Compiler

`compileSelection` (`packages/shared/src/product-selection/analytics-*.ts`) cuts a fact segment at every rule start and
end and gives, for each part, the include and exclude conditions of the slices call (a line counts when it matches any
include and no exclude), or one of:

- **empty**: some part of the segment has no include that selects anything; no call is made and the fact is `empty slice
  set`, never a zero from an unfiltered call;
- **too large**: more than 20 conditions on a side, or more than 45,000 ids in a part; the fact is `fact request too
  large`.

Each rule becomes one condition when that is exact, otherwise the ERP ids of the products it matches in our catalogue
(a condition on `product_ids`, so the union and the subtraction stay exact). Rules holding one id list of the same kind
are united; when a side still exceeds 20 conditions, compound rules are sent as ids too. It fails closed: an include
that resolves to nothing is dropped, never sent as an empty condition (in the contract that means all lines).

A rule has a condition form when all of this holds, otherwise it goes as ids:

- no name part;
- every named product and brand has its ERP id;
- every collection is an ERP category (`cat-<erp id>`), whose subtree analytics expands as we do;
- the facet values of one property entry belong to one characteristic facet whose name is exactly one active ERP
  property (names compared without surrounding spaces) and every value name is found among that property's own values;
  the value ids sent are those and the multiple values containing them. Known limit: a few ERP products reference
  another property's value under this property; when the property has its own value of the same name, the condition
  misses them (an ERP data issue);
- a typed characteristic names exactly one active property; a `contains` condition only while that property holds no text
  value longer than the 100 characters analytics keeps;
- (not a limit) several entries of one property all hold: the typed characteristics of one name stay one OR group, every
  other entry of that property is sent with `and_with_same_property`;
- at most 50 property filters and 10,000 ids per list.

Ids are read from the current catalogue at fact time (deleted products excluded). Conditions are evaluated by analytics
on its own catalogue data, so a product whose properties have not reached it yet is missing from the figure.

## Territory facts

The saved range history of the product territories is what responsibility, uniqueness and the fact are based on
(`docs/sales-planning.md`, "Product ranges follow history"), and reclassification never rewrites it. So its rules are re-evaluated at fact time (`TerritoryRangeConditionsService`), per product territory
and fact segment, from the rules the version froze:

- A customer's range of one territory may go as conditions only when, on every day it holds a saved product, the
  re-evaluated rules give exactly the saved products on exactly those days. Soft-deleted products take part: one deleted
  before the freeze but still matched makes the range differ, one deleted after it stays covered.
- Otherwise (a difference, no frozen rules, a selection too large to compile, more than 50,000 evaluated periods) that
  customer's range of that territory goes as the saved ids. Ranges of other territories and customers are not affected.
- The compiler turns the rules into conditions, dated by its own rule periods. Ranges of one customer never share a
  product on a day in our catalogue, so one slice per territory subtracts exactly there (where analytics classifies a
  product differently, two territories' conditions, or conditions and ids, can both match a line, subtracted twice); slices of the same days without excludes are united.
- Under a KPI product set the range and the set must both hold. The slice has one include list and one `condition`, so a
  side with a single include that names no list the condition already has goes into the condition and the excludes are
  united. When neither side fits, the whole read of that segment uses range ids.
- Conditions are sent unless they would take more calls than the ids (many territories per customer make more slices).
- The comparison is made on our catalogue; analytics evaluates conditions on its own, with the limits above.
- Range-change suggestions still use ids.

## Manager figures

A manager line of a plan without a territory counts all the manager's customers, planned or not, as the plain fact does
(`DIMENSION_COUNTERPARTY_MANAGER` without "main manager only": every manager the ERP lists on the customer). The slices
call can select by the **main** manager only (`counterparty_manager_ids`), which is not that definition: on dev data a
manager with no main customer but about a thousand listed ones would read zero. So each manager gets two disjoint slices:

- the main-manager selector;
- the ids of the customers whose ERP mirror (`counterparty_erp.managerIds`) lists the manager while `managerId` is
  someone else (at most 50,000 pairs per read, above it `fact request too large`).

The two add up to the plain definition (checked on dev: equal to the cent for the eight managers with order lines).
The second part rests on our mirror: a customer whose manager list never reached it is missed there, and while analytics
and mivend disagree about a main manager a customer can be counted twice or not at all. Department and head lines are
the sums of the manager lines below them, as everywhere. The viewer's visible customers narrow both slices; a manager
outside the viewer's team, and for a limited viewer a manager without a line, has no figure, never zero. Manager and
customer slices share one query, so they share its budget: a plan past it has no figure on any line.

## Brand and product group lists stay lists

Converting them would still change facts, so no data migration was written:

- Manager figures of a product set rest partly on our manager mirror (above); a brand or group list is counted by
  analytics from its own links.
- A territory plan reads a product set over lines: the manager's turnover outside the territory (`outsideFact`) is
  empty there, and the read has the slice budget instead of the plain call budget. A list without product ranges keeps both.
- On the sales basis a brand or group list has no figure, a product set shows revenue without VAT: the same definition
  would start to answer differently.

Frozen versions hold member ids per month and keep them. If a conversion is accepted despite the above, it is one include
rule per member window (dated by its months) on live sets and KPIs only.

## What analytics can take

Contract pin and slices copy (`order-slices.proto.ts`) v0.16.0; the manager selector and the AND of one property's entries
are in use. Asked from analytics (our product need defines the filter):

| Need | Wanted shape |
| --- | --- |
| Manager figures of a product set without our mirror | the slice selector over every manager of a customer, not only the main one |
| Product name part in a rule | `ProductCondition.name_contains`, case-insensitive |
| Text characteristics longer than 100 characters | `contains` over the whole value |
| A selection above the id limits | stored product sets referenced by id |
| Sales basis beyond about a year of lines | a higher scan limit (we read year by year, at most 4 calls per read) |

## Limits that remain

A figure past a limit is refused whole (`fact request too large` or the named error), never given in part.

| Limit | Where it still bites | What blocks removing it |
| --- | --- | --- |
| 10,000 ids per list, 45,000 ids per selection part, 50,000 per slice and per call | rules with no condition form: name part, text over 100 characters, explicit products, our own data gaps (no ERP id, a non-category collection, an ambiguous property) | `name_contains`, whole-text `contains`; stored product sets for large explicit selections |
| The same id limits on a territory range sent as ids | the saved range differs from its rules (reclassification, a product deleted before the freeze still matching), or no exact intersection with a KPI product set | stored product sets; for the intersection a second include list ANDed with the first |
| 20 conditions per side, 50 property filters per condition | many compound rules (they fall back to ids) | an analytics limit; stored product sets |
| 80 slices per call and 25 calls per read (sales basis: 40 and 4) | one slice per customer (two per manager) and dated window, also with conditions | sales: a higher scan limit and throughput; stored sets do not reduce slices |
| 100,000 range rows read per fact | territory plans with many customers times products, conditions or not | ours: the comparison and the id fallback load the saved rows |
| 50,000 evaluated periods or 1,000 frozen rules per product territory | beyond it that territory goes as ids | ours |
| 50,000 ids in one plan snapshot | member lists per month, territory members, ids named by frozen rules | ours; brand and group lists cannot become rules yet (above) |
| 200 fact calls per request, 1000 groups per group filter | long plans with changing member lists, wide group lists | ours and the report caps |

## Stages

1. Model and documents; single slice set read (done).
2. KPI slice sets on the shared rules; plans freeze rules (done, as a new `product` set dimension).
3. Fact requests with conditions through the compiler; update the proto copy (done for KPI product sets, the sales
   basis split and territory ranges; brand and group lists wait, above).
4. Remove the id-list limits where conditions replace the lists (done for territory ranges; the rest is above).
