# Partner account owner

ADR-003, #471 P3.3. The owner is never stored on the partner; every read derives it (`packages/shared/src/partner-owner-sql.ts`).

## Rules

- A dated individual assignment (`partner_owner_assignment`, targets a `staff_position`) wins, even when its position is vacant. A vacancy (a position without a current `staff_position_holder`) keeps the partner with the position, it never falls back to the territory; a vacant territory responsible falls back to the territory head.
- Without an individual assignment the owner is the responsible of the primary territory: its current assignee, else its head.
- A partner has exactly one open primary territory (#555), so no tie-break between primary territories is possible any more. History: until 2027-01-01 a partner in several primary territories (one per channel) took the owner of the earliest-started membership, then the lowest channel id, then the lowest member id (owner decision 2026-12-13); that ordering in `partnerOwnerSql` is dead code.
- Visibility follows the owner's reporting chain: the owner and everybody above them see the partner (skill reporting-hierarchy). No owner, no administrator: nobody but the whole-company scope sees it.
- `setPartnerOwner` needs the partner and the new owner in the caller's reporting scope; `clearPartnerOwner` (back to the territory owner) needs the whole-company scope. Owner decision 2026-12-13.
- A change counts from a day that is today or later and after the start of the current assignment; one chain per partner, serialized by the partner lock. A change on the day an assignment started corrects it.

Access rules and tests: `docs/access-control.md` ("Partner account owner").
