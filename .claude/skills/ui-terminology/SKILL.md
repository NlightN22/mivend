---
name: ui-terminology
description: Mandatory before adding or changing any user-visible label, column, filter name, picker, button, toast or i18n key in the storefront or the manager portal. One standard name per entity in Russian and English, from docs/terminology.md.
---

# UI terminology

1. Open `docs/terminology.md`, section "UI names of the main entities". Use exactly the Russian and English name from the table; the same entity has the same name in columns, filters, pickers, buttons, settings and toasts.
2. The counterparty is "Контрагент" / "Counterparty", the group "Группа контрагентов" / "Counterparty group", the commercial relationship "Партнёр" / "Partner", the person who logs in "Пользователь портала" / "Portal user". Never name the counterparty "Клиент", "Customer", "Client", "Компания" or "Company", and never call a person who logs in "customer" or "client".
3. The physical place of delivery, sale or activity is "Площадка" / "Site" in the manager portal (feminine: "новая площадка", "площадок", "площадке"). "Торговая точка" / "Trading point" is written only where the ERP object or stream is named; code and key names keep `tradingPoint`.
4. A new entity or a name missing from the table is added to the table in the same change (both languages), and the owner is asked when the name is not obvious.
5. Before finishing a UI change, grep the changed i18n files (`ru` and `en`) for the synonyms in the table and fix them.
6. Data from the database (counterparty names) is shown as is; only labels follow this table.
7. In the storefront the buyer's own organization is "Ваша компания" / "Your company".
