# Sales planning (SPM)

Concept and architecture for planning sales in the manager portal. It fixes who owns what, the shape of a plan and
its lifecycle, so the work can be staged. The product concept it is derived from covers more (forecast, growth
drivers, opportunities, KPI pay); those are later stages and are only placed here, not designed.

## Decisions (owner, 2026-11-28)

1. **Plans are hierarchical and reach the customer.** The first planned measures are turnover (sales amount) and gross
   profit. A department head sets targets down the org tree; each manager plans his or her own customers; the brand
   is a split inside a customer line. Planning is top-down and bottom-up with a visible gap.
2. **Fact comes from the analytics service, never from mivend.** Both bases exist and a plan picks one: order
   turnover (`GetOrderTurnover`) or sales documents net of returns (`GetSalesTurnover`). Mivend does not aggregate or
   edit facts.
3. **Approval goes through the external approvals service only.** The mivend `approval-workflow` plugin is not used for plans.
4. **Plans in the ERP are a later seed.** The ERP register of sales plans is not exported today; the Integration
   Service is asked to export it and mivend seeds history from it.

## Ownership

| Piece | Owner | Notes |
| --- | --- | --- |
| Plan, versions, lines, allocation, status, audit | mivend (PostgreSQL) | A business document with an org tree, owners and an approval; not an analytics table. |
| Fact (turnover, sales net of returns) | analytics service | Read over gRPC, ready aggregates. |
| Gross profit | analytics service | Needs the cost of each sold line fixed at the sale date (average purchase price). The service fixes it; mivend does not compute margins. Until it can, a plan carries turnover only. |
| Forecast, potential | analytics service (later) | Dated, with a method and history; never overwrites a plan. |
| Approval process | external approvals service | `POST /api/v1/approvals`, result event `approval.completed.v1` with `entityId` and `entityVersion`. |
| Historical plans | ERP, through the Integration Service | Seed only; the register is not exported yet. |

Plan, forecast, fact and potential are independent entities. A change of forecast never changes an approved plan.

## Model

- **Plan**: logical plan of one org unit and one period. `uuid`, a numeric human `number` from a sequence (documents
  of one plan are numbered `<number>-NN` by revision), `periodStart`, `periodEnd`, `departmentErpId`, `ownerId`,
  `parentPlanId` (the plan of the parent department; null at the top).
- **PlanVersion**: one revision. `versionNumber`, `status`, `basis` (`orders` or `sales`), `justification`,
  `createdBy`, `approvedBy`, `approvedAt`, `previousVersionId`, and a **snapshot**.
- **PlanLine**: `versionId`, `parentLineId`, `kind` (`department`, `manager`, `customer`, `brand`), the subject id of
  that kind, `metric` (`turnover`, `grossProfit`), `unit`, `currency`, and three amounts: `target` (from above),
  `proposal` (from the line owner, bottom-up), `amount` (the value that counts; defaults to `target`).
- **Snapshot** (immutable once submitted): the baseline fact of the previous periods for the same slices, the filters
  and slices applied, the version of the measure definitions (formula, source, returns and discount rules), and the
  allocation method (manual, proportional to history). This is the "history and filters at the time of planning".

Org units come from `Department.parentErpId`, managers from the customer's assigned manager, customers from the
counterparty. Slices that overlap (brand and product group) are never summed as independent volumes; a brand line is
one split of its customer line and the split sums to the parent.

### Allocation rules

- Every parent line shows its amount, the sum of its children and the **unallocated remainder** (negative = over
  allocated). Additive measures only; ratios (margin) are recomputed from their parts, never summed.
- Under- or over-allocation is allowed only where the approval rule says so; it is always shown.
- A line the owner proposed differently from the target keeps both values; the gap is data.

## Lifecycle

| Status | Meaning | Next |
| --- | --- | --- |
| `draft` | Editable within the editor's scope. | `submitted` |
| `submitted` | Sent to the approvals service, frozen. | `approved`, `returned`, `rejected`, `cancelled` |
| `returned` | Sent back with comments. | a new `draft` revision |
| `approved` | Immutable; the one effective version of the plan. | `superseded` by a newer approved version |
| `rejected`, `cancelled`, `superseded` | Closed. | none |

- A revision is a new draft copied from the latest version, whatever closed it (approved, returned, rejected or withdrawn),
  so a period is never left without a plan; only revising an approved version needs a justification. A user may withdraw
  a draft; a submitted version is closed only by a decision of the approvals service.
- An approved version never changes. A revision needs a justification and approval again; the previous approved version
  stays effective until the new one is approved. Exactly one approved effective version exists per plan.
- A result for a version that is no longer `submitted`, or for an older `entityVersion`, is ignored and logged.
- If the approvals service is unreachable the version stays `submitted` and the request waits in the outbox; a plan is a delay,
  never an error for the user.
- Every change of a target, a transition and an approval is audited (change journal).

## Access

Until stage 2 no read or edit path is open outside the services, and the scope below is required before the first one is
opened (allocation sums and copies included). Rights follow `docs/access-control.md`: a manager sees and edits his or her own lines, a department head the subtree of
the department, the general director everything; reads are scoped before any aggregate, as for the manager card. Separate
rights read, edit and submit a plan. Deciding belongs to the approvals service, not to a mivend right.

## Fact and plan against fact

The portal asks the analytics service for the fact of the plan's basis over the plan's slices and period and shows plan,
fact and the expected gap next to each other with the computation time. Nothing is stored back. A fact the service
cannot return yet (gross profit) is shown as unavailable, not as zero.

## Stages

| # | Stage | Result |
| --- | --- | --- |
| 1 | Skeleton | Plan, version, line model, allocation arithmetic with remainder, statuses and transitions, numbering, access, audit. Backend only. |
| 2 | Editor | Manager portal registry and editor: allocation down the tree, remainders, revision compare. |
| 3 | Fact | Plan against fact from the analytics service for both bases; reconciliation with the source. |
| 4 | Approval | Submit to the approvals service and apply the result event; the outbox and stale-result rules above. |
| 5 | Bottom-up | Managers propose amounts for their customers and brands from their own reports; the gap is shown. |
| 6 | Gross profit | Analytics fixes the cost per sold line; plan against fact for profit. |
| 7 | ERP plans | The Integration Service exports the sales-plan register; mivend seeds history. |
| 8 | Forecast, potential, opportunities, KPI | Later, after the data is reliable. |

Related: the manager card has placeholders for plan against fact and sales by key brand (#382); they are filled from
stage 3.

## Open questions

- Definition of "active", "new" and "lost" customer and the rules for attributing a customer when the manager changes.
- Which fact basis is the default for a plan; how returns not linked to an order are counted in `sales`.
- Planning periods, approval deadlines and the rule for closing a period.
- Approval routes in the approvals service (none exist yet); until then the outcome is approved or not approved.
- Whether the customer dimension is mandatory or each department head decides the detail of his or her plan.
