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

The tree is fixed: department, then the department head (`head`), then the manager, the customer and the brand. A department
splits into departments and heads, a head into managers, a manager into customers, a customer into brands; the top is
always a department line and every child keeps the metric of its parent. A head line carries the ERP id of the head, like a
manager line carries the manager's.

- **Plan**: logical plan of one org unit and one period. `uuid`, a numeric human `number` from a sequence (documents
  of one plan are numbered `<number>-NN` by revision), `periodStart`, `periodEnd`, `departmentErpId`, `ownerId`,
  `parentPlanId` (the plan of the parent department; null at the top).
- **PlanVersion**: one revision. `versionNumber`, `status`, `basis` (`orders` or `sales`), `justification`,
  `createdBy`, `approvedBy`, `approvedAt`, `previousVersionId`, and a **snapshot**.
- **PlanLine**: `versionId`, `parentLineId`, `kind` (`department`, `head`, `manager`, `customer`, `brand`), the subject id of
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
- The same holds at every level: the target of a department is split between its sub-departments and heads, the target of a head between its managers, then customers and brands; the remainder is shown at each level.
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
- The submit snapshot keeps `baseline` empty: the fact of the previous period is read live from the analytics service and is not frozen yet, so a revision compares plan with plan, not with a stored fact.
- A result for a version that is no longer `submitted`, or for an older `entityVersion`, is ignored and logged.
- If the approvals service is unreachable the version stays `submitted` and the request waits in the outbox; a plan is a delay,
  never an error for the user.
- Every change of a target, a transition and an approval is audited (change journal).

## Access

Rights `ReadSalesPlans`, `EditSalesPlans` and `SubmitSalesPlans` (docs/access-control.md) gate the admin API; the
`salesPlan` scope decides what each role sees, and it is applied before any aggregate, allocation sums included.

- **Manager (own):** plans that carry a line of the caller's manager id (or of a manager who granted visibility); inside
  them only that manager line and everything below it. The head and department lines above are shown as read-only totals whose
  sums cover the lines in scope only. A manager may change `proposalAmount` of the own lines in a draft, nothing else.
- **Department head (department):** plans of the own department and the departments below it, whole (the head lines included); may edit lines,
  create plans for the subtree, revise, withdraw and submit.
- **General director (all):** every plan.

Subjects are ERP ids: a department line carries the department ERP id, a manager line the administrator's ERP id, a
customer line the counterparty ERP id and a brand line the manufacturer id, so the same keys serve the analytics
service and a later seed from the ERP. Deciding belongs to the approvals service, not to a mivend right.

## Fact and plan against fact

The portal asks the analytics service for the fact of the plan's basis over the plan's slices and period and shows plan,
fact and the expected gap next to each other with the computation time. Nothing is stored back. A fact the service
cannot return yet (gross profit) is shown as unavailable, not as zero.

`salesPlanFact` returns the rows of the top-level lines (or the children of a given line). Manager and customer lines
read their own figure from the analytics service (dimension counterparty manager or customer, for the plan basis); a
department and head lines are the sum of the lines below them (managers, heads); a brand line has no fact yet. Amounts of one currency only (the one
with the largest total) are converted to minor units. Which metrics have a fact is data: `sales_plan_metric.factSource`
names the analytics measure (`turnover`), null means none (gross profit). The period is counted in whole days of the
business time zone. A figure is `null`, never zero, when the service does not answer, when the caller lacks
`ReadAnalytics`, when the answer is limited to the caller's analytics scope and does not contain the key, and for a
line shown only as a total outside the caller's plan scope. `gap` is fact minus plan.

## Stages

| # | Stage | Result |
| --- | --- | --- |
| 1 | Skeleton | Done (1.1.63): plan, version, line model, allocation arithmetic with remainder, statuses and transitions, numbering, audit. |
| 2 | Editor | Done: scoped admin API and rights, manager portal registry and editor, revision compare. |
| 3 | Fact | Done for turnover: plan against fact from the analytics service for both bases. |
| 4 | Approval | Wired: submit queues a request, the result is applied; waits for the approvals service to accept the `sales-plan.approval` type (docs/external-approvals.md). |
| 5 | Bottom-up | Done: managers propose amounts on the own lines; the gap to the target is shown. |
| 6 | Gross profit | Waits for the analytics service to fix the cost per sold line; the metric exists, its fact is unavailable. |
| 7 | ERP plans | Waits for the Integration Service to export the sales-plan register; nothing is invented on this side. |
| 8 | Forecast, potential, opportunities, KPI | Later, after the data is reliable. |

Related: the manager card has placeholders for plan against fact and sales by key brand (#382); they are filled from
stage 3.

## Open questions

- Definition of "active", "new" and "lost" customer and the rules for attributing a customer when the manager changes.
- Which fact basis is the default for a plan; how returns not linked to an order are counted in `sales`.
- Planning periods, approval deadlines and the rule for closing a period.
- Approval routes in the approvals service and its acceptance of the `sales-plan.approval` type; until then a request is answered with an error and the version goes back to its author.
- Whether the customer dimension is mandatory or each department head decides the detail of his or her plan.
