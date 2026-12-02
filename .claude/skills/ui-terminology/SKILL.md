---
name: ui-terminology
description: Mandatory before adding or changing any user-visible label, column, filter name, picker, button, toast or i18n key in the storefront or the manager portal. One standard name per entity in Russian and English, from docs/terminology.md.
---

# UI terminology

1. Open `docs/terminology.md`, section "UI names of the main entities". Use exactly the Russian and English name from the table; the same entity has the same name in columns, filters, pickers, buttons, settings and toasts.
2. In the manager portal the customer is "Клиент" / "Customer" (the counterparty entity). Do not write "Компания", "Контрагент", "Company", "Client" or "Counterparty" in a business screen; an ERP exchange screen may name the ERP object.
3. A new entity or a name missing from the table is added to the table in the same change (both languages), and the owner is asked when the name is not obvious.
4. Before finishing a UI change, grep the changed i18n files (`ru` and `en`) for the synonyms in the table and fix them.
5. Data from the database (customer names) is shown as is; only labels follow this table.
6. In the storefront the buyer's own organization is "Ваша компания" / "Your company".
