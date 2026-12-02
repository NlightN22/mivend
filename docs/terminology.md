# Terminology

Fixed vocabulary for documents and payments, and the UI names of the main entities. Use these terms in code, UI, docs and issues.

## Documents

| Term | Meaning | Who issues it | Source of truth |
| --- | --- | --- | --- |
| **Proforma invoice** (`ProformaInvoice`) | A payment request issued before shipment: number, organization, lines, amounts at that moment. Not an accounting document. Requested on demand or created by the payment flow, versioned and immutable (#206). | mivend | mivend |
| **Sales invoice** (`SalesInvoice`) | The fact of sale and actual shipment (in ERP: realization of goods and services). Creates the receivable. Mirrored read-only, keeps the ERP's id and number. | ERP, never mivend | ERP |
| **Payment** | Money received: bank payment, cash receipt, card payment. | payer / ERP / acquirer | by origin |
| **Sales return / credit note** | A return from the customer. | ERP | ERP |

- A proforma invoice is not a sales invoice and never becomes one: the sale is the ERP's fact.
- **Version** of a proforma invoice: a changed order content makes a new document (own number, `version` + 1); the
  older one is `superseded` (kept, still payable; "there is a newer version"). The version is the last part of the number
  `<order number>-<NN>-<version>`; user-facing statuses are Current / Superseded / Cancelled, never "paid".

## UI names of the main entities (ru and en)

One name per entity in every label of the manager portal: columns, filters, pickers, buttons, settings, toasts. The storefront wording of the buyer's own organization is not decided yet (the buyer may read "Компания" / "Company" for their own company); the label sweep leaves the storefront alone until the owner decides. The code name
may differ; the UI name does not. A new label is written from this table, never invented.

| Entity (code) | Russian | English | Notes |
| --- | --- | --- | --- |
| Counterparty | Клиент | Customer | Never "Компания", "Контрагент", "Company", "Client", "Counterparty" in business screens. ERP exchange and reconciliation screens may name the ERP object "Контрагент" / "Counterparty". |
| Counterparty group | Группа клиентов | Customer group | A group always means the group and all subgroups (`docs/list-filters-inventory.md`). |
| Our legal entity (Organization) | Организация | Organization | Not "Юрлицо", "Legal entity". |
| Department | Подразделение | Department | ERP division; a reporting cut, not an access rule. |
| Branch | Филиал | Branch | mivend's own entity. |
| Manager (administrator) | Менеджер | Manager | "Менеджер клиента" / "Customer's manager", "Менеджер заказа" / "Order manager". |
| Territory assignee | Ответственный | Assignee | Territories only. |
| Trading point | Торговая точка | Trading point | "Point of sale" only for the ERP stream name. |
| Contract | Договор | Contract | "Контракт" only for an event contract (integration). |
| Order | Заказ | Order | |
| Proforma invoice | Счёт на оплату | Proforma invoice | Never bare "invoice" (see below). |
| Sales invoice | Реализация | Sales invoice | The ERP's fact of sale. Not yet true in the UI: the English labels say "Realization" and "Sale documents"; the sweep changes them once the owner confirms this row. |
| Payment | Платёж | Payment | |
| Settlements | Взаиморасчёты | Settlements | |
| Product | Товар | Product | |
| Warehouse | Склад | Warehouse | |
| Price type | Тип цены | Price type | |
| Sales channel | Канал продаж | Sales channel | |
| Territory | Территория | Territory | |

## The word "invoice" alone

**Do not use bare "invoice" anywhere** (code, UI, docs, issues, commits). Say *proforma invoice* or
*sales invoice*. The old `Invoice` entity is the proforma invoice and was renamed in #223 (table `proforma_invoice`); the SalesInvoice mirror
is a separate later task. The legacy persisted keys, routes and file names were renamed in #223 (document type `proforma-invoice`,
`/proforma-invoices` routes, `ReadProformaInvoice` permission, access-scope key `proformaInvoice`).

## Mapping from external and legacy names

- The order-changed event's `linkedDocuments[]` kind `proforma_invoice` (event-contracts >= 0.63.0) maps to
  ProformaInvoice. The legacy kind `invoice` is no longer produced or accepted by the integration side (deployed
  2026-10-12, no compatibility layer); `payment` and `realization` (maps to the future SalesInvoice) are unchanged.
  Not yet observed live: no posted proforma is linked to an order on the integration contour.
- GraphQL fields and types renamed to `proformaInvoice*` (for example `PaymentAttempt.proformaInvoiceId`) are a
  breaking change for external Shop API / Admin API clients.

## Related

- Form of payment vs terms: `docs/payments.md`, "Target model".
- Identity of documents: `docs/identifiers.md`.
