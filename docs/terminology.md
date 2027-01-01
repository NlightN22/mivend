# Terminology

Fixed vocabulary for documents and payments, and the UI names of the main entities. Use these terms in code, UI, docs and issues.

## Documents

| Term | Meaning | Who issues it | Source of truth |
| --- | --- | --- | --- |
| **Proforma invoice** (`ProformaInvoice`) | A payment request issued before shipment: number, organization, lines, amounts at that moment. Not an accounting document. Requested on demand or created by the payment flow, versioned and immutable (#206). | mivend | mivend |
| **Sales invoice** (`SalesInvoice`) | The fact of sale and actual shipment (in ERP: realization of goods and services). Creates the receivable. Mirrored read-only, keeps the ERP's id and number. | ERP, never mivend | ERP |
| **Payment** | Money received: bank payment, cash receipt, card payment. | payer / ERP / acquirer | by origin |
| **Sales return / credit note** | A return from the customer. | ERP | ERP |

- **Commercial offer** is a print form of the proforma invoice (same number and version, same lines and totals, no
  payment details), not a document of its own: no entity, no number, no ERP counterpart (`docs/payments.md` "Print forms").
  Russian UI: "Коммерческое предложение"; the menu that lists the forms: "Печатные формы" / "Print forms".
- A proforma invoice is not a sales invoice and never becomes one: the sale is the ERP's fact.
- **Version** of a proforma invoice: a changed order content makes a new document (own number, `version` + 1); the
  older one is `superseded` (kept, still payable; "there is a newer version"). The version is the last part of the number
  `<order number>-<NN>-<version>`; user-facing statuses are Current / Superseded / Cancelled, never "paid".

## UI names of the main entities (ru and en)

One name per entity in every label: columns, filters, pickers, buttons, settings, toasts. In the storefront the buyer's own organization is "Ваша компания" / "Your company"; the manager portal names it "Контрагент" / "Counterparty". The code name
may differ; the UI name does not. A new label is written from this table, never invented.

| Entity (code) | Russian | English | Notes |
| --- | --- | --- | --- |
| Counterparty | Контрагент | Counterparty | Never "Клиент", "Customer", "Client", "Компания", "Company" as its name. |
| Counterparty group | Группа контрагентов | Counterparty group | A group always means the group and all subgroups (`docs/list-filters-inventory.md`). |
| Partner | Партнёр | Partner | The unit managing commercial relations. |
| Portal user | Пользователь портала | Portal user | The person who logs in (Vendure Customer and User of one person). Never "Клиент" / "Customer" / "Client". |
| Our legal entity (Organization) | Организация | Organization | Not "Юрлицо", "Legal entity". |
| Department | Подразделение | Department | ERP division; a reporting cut, not an access rule. |
| Branch | Филиал | Branch | mivend's own entity. |
| Manager (administrator) | Менеджер | Manager | "Менеджер контрагента" / "Counterparty's manager", "Менеджер заказа" / "Order manager". |
| Territory assignee | Ответственный | Assignee | Territories only. |
| Site (code: trading point) | Площадка | Site | Feminine in Russian ("новая площадка", "площадок"). "Торговая точка" / "Trading point" only where the ERP object or stream is named; "Point of sale" only for the ERP stream name. The storefront wording is reviewed separately (#476). |
| Contract | Договор | Contract | "Контракт" only for an event contract (integration). |
| Equipment (terms of a non-credit contract) | Оборудование | Equipment | Value, write-off share of the brand turnover, written off, remaining, shortfall: "Стоимость оборудования", "Доля списания от оборота бренда", "Списано", "Остаток", "Недобор" (#492). |
| Partner risk level | Уровень риска | Risk level | Low / medium / high (Низкий / Средний / Высокий); the effective level is the worse of the calculated and the expert one. |
| Partner block (stop flag) | Блокировка партнёра | Partner block | While one is active the partner's counterparties get no new orders. Levels: manager, head, security (Менеджер / Руководитель / Безопасность). |
| Order | Заказ | Order | |
| Proforma invoice | Счёт на оплату | Proforma invoice | Never bare "invoice" (see below). |
| Sales invoice | Реализация | Sales invoice | The ERP's fact of sale. The English UI never says "Realization" or "Sale documents". |
| Payment | Платёж | Payment | |
| Settlements | Взаиморасчёты | Settlements | |
| Product | Товар | Product | |
| Warehouse | Склад | Warehouse | |
| Secured quantity | В наличии или в резерве | In stock or reserved | The part of an ordered quantity that counts toward discount thresholds. |
| Price type | Тип цены | Price type | |
| Sales segment | Сегмент продаж | Sales segment | The kind of buyer or trade the territory serves (for example business, retail, wholesale). Not a Vendure Channel. |
| Territory | Территория | Territory | |

## Target client model terms

Target vocabulary of the architecture set (`docs/architecture/spm/ux-001-glossary.md` holds the definitions; ADR-001..003 the rules). Use these terms in new work; the UI names of Counterparty, Counterparty group, Partner, Portal user and Site are in the table above.

| Term | Meaning |
| --- | --- |
| **Partner** | The unit managing commercial relations; has at least one counterparty and one site. |
| **Counterparty** | The party with which documents are issued and settlements are kept; belongs to exactly one partner. |
| **Site** | A physical place of activity, delivery, sale or consumption; may exist standalone. Replaces "trading point"; UI name "Площадка" / "Site" (table above). |
| **Portal user** | An account with explicitly allowed access to a counterparty (Vendure Customer/User). |
| **Commercial territory** | Responsibility for sales to partners. |
| **Coverage territory** | Responsibility for physical sites; independent of the commercial territory. |
| **Market type** | Whom we sell to: B2B, B2C, B2G. |
| **Sales segment** | The kind of buyer or trade the territory serves (for example business, retail, wholesale). Not a Vendure Channel. |

## The word "invoice" alone

**Do not use bare "invoice" anywhere** (code, UI, docs, issues, commits). Say *proforma invoice* or
*sales invoice*. The old `Invoice` entity is the proforma invoice and was renamed in #223 (table `proforma_invoice`); the SalesInvoice mirror
is a separate later task. The legacy persisted keys, routes and file names were renamed in #223 (document type `proforma-invoice`,
`/proforma-invoices` routes, `ReadProformaInvoice` permission, access-scope key `proformaInvoice`).

## Rebate and retro-bonus

- *Rebate*: our own reward program for a reached result (`docs/architecture/spm/adr-010-commercial-terms.md`).
- *Retro-bonus*: the ERP term and its read-only mirror until the last ERP program ends. The UI shows one program name, never both words for one thing.
- UI label of *rebate*: the owner's page concept calls it retro bonus (ru "Ретробонусы"), so both languages show that name; code and API keep `rebate`.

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
