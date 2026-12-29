---
name: commercial-terms-docs-first
description: Use before changing, designing or reviewing anything about special terms, rebates (agreements, programs, settlements), marketing activities, discounts, mechanics, scopes, registers or their lists and forms. Read the ADR and docs first; never invent a rule in code.
---

# Commercial terms: documents first

Owner rule (2026-12-29). Every change to special terms, rebates, marketing activities, discounts and their registers starts
with reading, in this order, and the change quotes what it relied on:

1. `docs/architecture/spm/adr-010-commercial-terms.md` (owner decisions, the sections for the entity you touch), then
   `adr-010-mechanics.md`, `adr-010-concept-pages.md`, `adr-010-line-price-contract.md`, `adr-010-ui-gap.md` as needed.
2. `docs/special-terms-and-marketing.md`, `docs/rebate.md`, `docs/commercial-scope.md`, `docs/external-approvals.md` (grant section).
3. The owner's concept originals, if present on the host: `/root/commercial-concept/`.
4. `grep` the issues and memory for the entity before asking the owner anything.

A rule that is not in these documents is not decided: ask (plain numbered list with a recommendation) and write the answer
into the ADR and the issue in the same change. Never settle it in code.

## The boundary between the documents (owner, 2026-12-29)

- **Special terms**: narrow. A partner, then named counterparties picked by hand; tied to a commitment. Never "all customers".
- **Rebate (agreement, program)**: also named partners or counterparties picked by hand; a mass program is several chosen
  participants, never everybody.
- **Marketing activity**: the wide tool. All customers, a segment or a larger list, any mechanic (discount, ladder, gift,
  bundle, fixed price, rebate program). It brings a budget, efficiency and forecast. More than a handful of picked
  clients is a marketing activity, not special terms (the exact number is not decided).
- Registers are separate: special terms, rebates, marketing. A row of one must not show in the list of another.

## Checklist before the change

- Which document owns this behaviour, and what does it say? (Quote the line.)
- Does the change move a boundary above? Then the owner decides first.
- The docs and the ADR are updated in the same commit; the issue gets the decision.
