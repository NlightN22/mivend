# Staff positions and vacancies

ADR-003, #471 P3.4. A territory is assigned to a position, not to a person.

## Model

- `staff_position`: a unique position (name, the head it reports to). Never deleted while assignments point at it.
- `staff_position_holder`: the dated person on the position, `[validFrom, validTo)`. One open record per position, one position per person at a time (exclusion constraints). Appointing closes the previous record at the date; a change on the day a record started corrects it.
- `partner_owner_assignment` points at a position. `territory_assignee` has an optional `positionId`; a record without one is a direct person assignment and is never a vacancy.
- `administratorId` on `staff_position` and on `territory_assignee` is the current holder, written in the same transaction as the holder change, so every existing reader keeps working. A change counts from today: the territory record closes and a new one opens, earlier days keep the earlier holder.
- A position with no current holder is a vacancy and keeps its areas of responsibility.

## Operations

- `setTerritoryPosition` makes a position responsible for a territory from today; `setTerritoryAssignee` assigns a person, linked to the position the person holds if there is one.
- `setStaffPositionHolder` appoints, `vacateStaffPosition` leaves the position vacant, both from today.
- `territoryVacancies` is the head's worklist: vacant positions responsible for active territories of the head's subtree, with the territory heads and the day the last holder left. Filters: position name, territory head.

Access: `docs/access-control.md` ("Staff positions and vacancies").
