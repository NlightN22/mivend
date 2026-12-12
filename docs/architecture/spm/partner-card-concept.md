# Partner card: concept checklist

Living checklist of the designer concept of the partner card (six tabs: Overview, Structure, Sites, Finance,
Portal access, History) against what the product has. Update the status column when a gap closes.

Status values:

- **built**: real data from the existing API.
- **backend**: needs a small backend field or aggregate; named in the row.
- **in development**: shown with the shared `MvInDevelopment` marker (label of the element plus a muted
  "In development" badge and a placeholder value); nothing is invented.
- **dropped**: deliberately not built; the reason is in the row.

The marker is `packages/ui-kit` `MvInDevelopment`: a neutral status badge and a muted placeholder, tokens only.

## Binding decisions the card keeps

- A partner is the commercial unit (owner, plans, credit control); a counterparty is the legal unit; a partner has
  at least one counterparty.
- The partner credit limit and term are explicit figures changed only through the credit-change approval
  (ADR-008). The card never edits them in place. No partner-level request form exists yet, so "change limit" and
  "change term" are shown disabled with the marker.
- An empty credit figure means a prepayment partner and is shown as "No credit (prepayment)".
- No new permissions: each tab keeps its right (`ReadPartners`; Finance `ReadCounterpartyCredit`; Portal access
  `ManageCounterpartyPortalAccess`; History `ManagePartnerStructure`).

## Overview

| Concept element | Status | Note |
| --- | --- | --- |
| Counts: counterparties, sites, portal users | built | counterparties from the card, sites from the site count, portal users from the portal read (`+` when partial) |
| Data quality percent and "data in good state" card | in development | no partner-level quality figure exists; the sites tab carries the real site checks |
| Responsible manager card, change manager | built | existing responsible editor |
| Responsible manager "write" button | dropped | the portal has no messaging feature |
| Credit and payment: limit, term | built | `ReadCounterpartyCredit` only; empty shows "No credit (prepayment)" |
| Credit "request change" button | in development | links to the Finance tab, where the disabled buttons carry the marker |
| Portal access card: access state, user count, manage access | built | link to the Portal access tab for holders of the right |
| Structure card: first counterparties, all counterparties link | built | name, tax id, KPP; status is on the Structure tab |
| Sites card: first sites with verification, all sites link | built | location confirmed or not |
| Recent events: structure log | built | `ManagePartnerStructure` only; "all history" opens the History tab |
| Header: avatar, number, status, manager, edit, create document, menu | built / dropped | number, status, manager and the structure menu exist; edit is the form on the Overview; "create document" has no partner-level documents |

## Structure

| Concept element | Status | Note |
| --- | --- | --- |
| Explanatory notice | built | short info notice, dismissible per session |
| Summary: counterparties, portal users | built | users from the portal read |
| Summary: contracts count | in development | no partner-level contract count |
| Counterparty table: name, tax id and KPP | built | |
| Role or note of a counterparty (head, branch, subsidiary) | in development | no such field; the ERP head-counterparty marker only feeds review |
| Portal users per counterparty | built | from the portal read, joined by counterparty |
| Contracts per counterparty | in development | no batched per-counterparty contract count |
| Status of a counterparty | backend | `PartnerCounterparty.isActive`, one column of the existing read |
| Add, move, split, merge | built | existing add picker and structure dialogs |
| Row remove | built | existing |
| Bulk row selection | dropped | no bulk action exists for a selection |
| Structure change list | built | the structure log, latest entries |

## Sites

| Concept element | Status | Note |
| --- | --- | --- |
| Counters: total, confirmed, need check, unconfirmed | built | counted by the site registry filter (`partnerId` plus the check codes), no per-row work |
| Map of sites | in development | no map component or tiles |
| Add site | in development | sites are created on the counterparty |
| Link site | built | existing picker |
| List: address, coordinates, source, verification, last check | built | existing row |
| List: site type or activity | in development | no such field |
| List: responsible per site | dropped | the responsible is a partner figure, not a site one |
| Status chips, search, column chooser | dropped | the partner list is short and paged; the registry page owns filtering |
| "About statuses" note | built | short info note |

## Finance

| Concept element | Status | Note |
| --- | --- | --- |
| Credit limit, payment term | built | |
| Credit state | built | "Credit set" or "No credit (prepayment)" |
| Used, available, usage bar | in development | no partner-level receivables aggregation |
| Overdue debt | in development | same |
| Change limit, change term | in development | disabled; ADR-008 flow has no partner-level request form yet |
| Create approval | in development | same |
| Per-counterparty finance table | in development | balance, limit, used, debt by age need a batched read by partner; counterparty name and tax id are real |
| By counterparties / by sites switch, export | dropped | follows the per-counterparty table |
| Credit terms: limit, term | built | |
| Percent or commission | in development | not stored |
| Basis (credit agreement) | in development | not stored |
| Recent financial events | in development | the log has the one-time credit initialisation only; approvals are not mirrored |
| Commitments panel | built | existing, `ReadCounterparty` |

## Portal access

| Concept element | Status | Note |
| --- | --- | --- |
| Access state, users, counterparties with access | built | |
| "How access works" note | built | |
| Access structure: partner, counterparties, user avatars | built | |
| User table: name, role, email, status | built | grouped per counterparty, paged |
| Phone | in development | not in the read |
| Accessible counterparties per user | built | the user's counterparty is the group it sits in |
| Last login | in development | not stored |
| Invite, configure, assign, disable | in development | done on the counterparty card today |
| Filters by role, counterparty, status | dropped | grouped list is short; revisit with a flat user read |

## History

The concept has no History screen. The tab is the structure log as a timeline (same entry component as the
Overview and Structure cards).

| Element | Status | Note |
| --- | --- | --- |
| Timeline of structure changes, actor, date, reason | built | |
| Credit initialisation entry | built | operation label added |
| Credit-change and manager-change events | in development | not in the structure log |

## Where the concept differs from our standards

- Concept tables with a checkbox column, page-size selector and bulk menus are replaced by the list patterns of
  the manager portal; no bulk operation exists for these lists.
- Concept status chips use free colors; the card uses `MvStatusBadge` variants only.
- The concept offers a "create document" menu on the partner; documents belong to counterparties here.
- The concept shows credit editing buttons as plain actions; the product routes every figure change through the
  approval, so the buttons stay disabled until that request form exists.
