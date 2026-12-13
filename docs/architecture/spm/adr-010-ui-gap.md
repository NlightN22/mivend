# ADR-010 interfaces: what is built and what is not

Source: `adr-010-commercial-terms.md`, sections "Interfaces", "Documents", "Execution and concurrency". State of 2026-12-13. "Package" means built and audit-signed but not yet on prod. Dates are estimates in calendar days from the day the work starts, without waiting for audit and release.

| # | Interface item (ADR) | Where | State | Owner | Branch | Due |
|---|---|---|---|---|---|---|
| 1 | Section "Commercial terms" in the menu, by rights, existing menu reused | manager | not built | 330 (agent) | feat/488-commercial-terms-section | +1 d |
| 2 | Overview page: counters, attention items (ending, margin deviations) | manager | not built | 330 | feat/488-commercial-terms-section | +3 d |
| 3 | Special terms registry (+ detail) | manager | form on /discounts only (package 1.1.17x); registry not built | 352 | feat/487-special-terms-registry | set by 352 |
| 4 | Rebates: agreements registry across partners, shared filters, search, paging | manager | not built | 330 (agent) | feat/488-commercial-terms-section | +1 d |
| 5 | Rebates: programs registry | manager | not built (backend slice 1 audit-pending) | 330 | feat/486-rebate-programs | +4 d after audit |
| 6 | Rebates: settlements registry | manager | not built | 330 (agent) | feat/488-commercial-terms-section | +1 d if small |
| 7 | Marketing activities page | manager | not built | 330 skeleton, 352 backend (#487) | feat/489-marketing-skeleton | +5 d skeleton |
| 8 | Settings: templates, slices and metrics, compatibility, financial policy and limits, authority, calculation and publication parameters | manager | not built (catalogs exist as data) | 330 | feat/490-commercial-settings | +6 d read pages |
| 9 | Registers filter by status, period, partner, brand, territory, responsible | manager | per registry (items 3-7) | 330/352 | - | with each registry |
| 10 | Creation: "Create" by rights, from the partner card with the partner prefilled | manager | built in the partner card (package 1.1.177) | 352 | feat/485-rebate-ui | - |
| 11 | Creation from the registry with a partner picker | manager | not built | 330 (agent) | feat/488-commercial-terms-section | +1 d |
| 12 | Mass programs created only from the registry; card connects a partner to an existing program | manager | not built | 330 | feat/486-rebate-programs | +4 d after audit |
| 13 | Forms: template first, compatible fields kept with a warning, draft autosave, validation summary focused on the first error | manager | draft form built; template switch warning and autosave not built | 352 | feat/485-rebate-ui | +2 d |
| 14 | Partner card: rebate progress (current and target step, missing volume) | manager | built (package 1.1.177) | 352 | feat/485-rebate-ui | - |
| 15 | Partner card: settlements and history | manager | settlements built; history not built | 352 | feat/485-rebate-ui | +2 d |
| 16 | Partner card: counts, expected bonus forecast labelled apart from the confirmed one | manager | not built | 330 + 352 | feat/491-card-forecast | +4 d |
| 17 | Partner card: current terms with the commitment link, several commitments shown independently | manager | not built | 352 | feat/487-special-terms-registry | +3 d |
| 18 | Partner card: available programs (check, connect), activities | manager | not built (needs #486 join API, #487) | 330 | feat/486-rebate-programs | +5 d after audit |
| 19 | Contract edit warns about related active terms | manager | not built | 352 | - | +3 d |
| 20 | Client portal: bonus tool with progress, rate, data date, nearest term | storefront | API built and signed (package after 1.1.177), page not built | 330 (agent) | feat/492-client-bonus-tool | +2 d |
| 21 | Client portal: expected amount, confirmed bonus, settlement history | storefront | API built (settlements), page not built | 330 (agent) | feat/492-client-bonus-tool | +2 d |
| 22 | Client portal: available programs, version and acceptance where required | storefront | not built (needs program publication and acceptance) | 330 | - | +8 d after #486 slice 2 |
| 23 | Client portal: in the order, applicable promotions and what is missing to a public threshold | storefront | not built | 330 | - | +8 d |
| 24 | Order: "explain the price" for authorized managers, "why another promotion was not applied" | manager | trace API exists (#481), page not built | 330 (agent) | feat/493-explain-price | +3 d |
| 25 | Order: the reserve does not reduce the amount to pay until a settlement method is arranged | both | rule kept by the pricing code (reserve is zero today) | 330 | - | with the real reserve |
| 26 | Roles: manager, sales head, marketer, commercial department, finance, settings administrator, client; access checked on the server | both | rights ReadRebate and ManageRebateAgreement for the general director only; the role mapping and narrowing by reporting subtree not built | 330 | - | +4 d after the owner names who gets what |
| 27 | Documents: SpecialCommercialTerms (form), RebateAgreement (card form), RebateProgram, MarketingActivity, RebateSettlement (finance review by policy) | manager | agreement and special terms forms built; program, activity and settlement review screens not built | 330/352 | - | per item |
| 28 | Execution: every source record open for checking (source document, rule version, base, amount per line, reasons, calculation id) | manager | not built | 330 | - | +6 d |

Open owner decisions that block items: who gets which rebate rights (26), the base of the reserve in the floor (25), the accumulation formula for compatibility settings (8), the topic and the access for the settlement event (27).
