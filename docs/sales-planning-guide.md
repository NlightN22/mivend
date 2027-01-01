# Sales planning: a guide for managers and heads

For the people who plan a month or a quarter by partner. Rules and models are in `docs/sales-planning.md`,
`docs/territories.md` and `docs/territories-partner-members.md`; this page only says what to click, in order.
Everything is in the manager portal under **Planning**.

## What is what

- **Territory**: the set of partners one department answers for in one sales segment. It has a head and an assignee.
- **Sales plan**: a target for a period over a territory, split down the reporting chain: department, head, manager, partner.
- **Plan line**: one row of that tree with a target, a proposal, a plan amount, the allocated amount and the remainder.
- **Part**: the part of the plan one person answers for. Each part goes to the approvals service on its own.
- **KPI**: the measure of the plan (for example order turnover). A plan has at least one.

## For a head: build and send the plan

1. **Check the territory.** Planning, Territories, open yours. Members: every partner you plan must be a member.
   The head and the assignee must be set and linked to an ERP user, otherwise the plan shows the notice
   "The territory assignee has no ERP user: the plan has no manager line".
2. **Check the gaps.** **Coverage and control** lists partners that sit in no territory; **Gaps and overlaps** lists product overlaps and uncovered products.
   Fix them on the partner card before planning; a partner outside any territory has no plan line.
3. **Create the plan.** Planning, Sales plans, **Create plan**: pick the territory, the period, the basis (orders or sales) and the KPI.
   The plan opens as a draft with the department and its head.
4. **Type the target.** In the tree, type the amount of your line in the **Plan** column. The remainder column shows what is not given out yet.
5. **Give it to the next level.** Press **Allocate** on your line: choose a method (weights, even, history, seasonality or manual),
   press **Calculate** to see the split without saving, then **Apply**. A reserve can be kept back only where the planning model allows it.
6. **Check partners.** The Partners tab lists the partners of the composition frozen on the creation day, with plan, fact and partner total.
   If members changed, press **Refresh composition** and read what changed.
7. **Send for approval.** Press **Send for approval**. Until the approvals service decides, the sent lines cannot be changed and
   the draft cannot be withdrawn. The Approval block shows each part with its number and state. A part is refused while a line is not
   allocated in full (remainder not zero and no reserve).

## For a manager

1. When a head allocates to you, your line appears in the tree with the target. Open Sales plans and find the plan.
2. Type your **proposal** if you disagree; the target and your proposal are both kept and the gap is shown to the head.
3. Allocate your line to your partners the same way (Allocate), then press **Send for approval** on your line. Parts go from the bottom up:
   your part is sent first, and the head can send the next part only after the parts below it are approved ("The parts below must be approved first").
   Once your part is sent, its lines cannot be changed. You see only your own line and the partners below it.

## After the decision

- **Approved**: the version is effective. To change it, press **Cancel plan** with a reason, wait for the decision, then create a
  new version to plan again (**Create new version** on the plan card).
- **Returned or rejected**: the part goes back to its author with the approver's comment. Fix the lines and send again.
- **Plan against fact**: the card compares the plan with the analytics fact. If it says the analytics service did not answer,
  reload later; the plan itself is not affected.
- **Plan totals** (Planning, Plan totals): the consolidated plan per partner over all plans that cover it.

The manager steps, the approval, the rejected path and the cancellation were walked on the integration contour with the external approvals service.

## Where to look when something is missing

| You see | Meaning | Do |
| --- | --- | --- |
| No partner on the Partners tab | not a member of the territory on the composition day | add the member, then Refresh composition |
| "Partners outside your access: N" | partners outside your scope are counted but not named | ask for a responsible administrator on those partners |
| Send for approval is refused with an unreconciled line | a line differs from its children plus reserve | allocate the remainder or keep a reserve |
| No manager line | the territory assignee has no ERP user | link the user to an ERP user |
