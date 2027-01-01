# Printed documents

Rule and checklist: `.claude/skills/printed-documents/SKILL.md`. This page is the current state.

## Kinds that are issued documents

| Kind group | Record entity | Table |
| --- | --- | --- |
| Contract forms (framework, deferred payment, commitment annex, supplementary agreement, registration sheet of a confirmed contract file; one sheet per file; equipment annex and equipment settlement act, see `docs/contract-ownership.md`) | `ContractDocument` | `contract_document` |
| Rebate forms (supplement, annex, accrual report) | `RebateAgreementDocument` | `rebate_agreement_document` |
| Special-terms commitment form | `SpecialTermsForm` | `special_terms_form` |

Each row has its own `uuid`, `number`, the PDF key in the private bucket, and since #548 `language`, `bodySha256` (the
approved body that printed) and `contentSha256` (the issued PDF), and since #547 `bodySource` (`default` or `uploaded`: the manager shows a note on a print made from the default body). Rows issued before keep these null.

## QR

Payload `mv1:<uuid>:<number>:<hash8>`: `hash8` is the first eight characters of `bodySha256`; text only, no link, no
personal data. The code (17 mm) is the footer of the browser print: it repeats on every page inside a 24 mm bottom
margin reserved for it, so it never covers the body. Only `DocumentTemplatePdfService.renderIssued` adds it.

The QR number is always the number of the record row. The special-terms form prints `<terms number>-<form number>` as
its document number; the QR carries only the form number (the row's), which a scan looks up.

## Default bodies (#547)

Every template kind ships neutral ru and en bodies in the product (`templates/default-bodies*.ts`: the contract forms,
the rebate kinds, the special-terms form, the registration sheet). They name the parties and the document facts and
carry no company data or legal wording of their own. An approved body uploaded on the print templates page overrides
the default for its language; an uploaded but unapproved body still refuses the print rather than falling back. A unit
test renders every kind in both languages with its declared placeholders.

## Decisions

- No template history: a reprint after a template change is a new document with its own uuid and number; the old one
  stays valid for its own scan.
- The PDF hash cannot be inside the QR it prints; the QR carries the body hash, the record carries both.
- Verification of an uploaded scan (reading the code, comparing, page count) is built as B1 (`docs/scan-verification.md`): the worker reads the code, matches it with the issued record and stores an advisory result; staff still confirm; the scan flag on
  the manager card stays a warning until then; blocking orders is a separate switch the owner will announce.
- Contracts signed on the client's own form (fingerprint, manual confirmation, registration sheet) are designed in `docs/client-form-contracts.md` (#548 C).
