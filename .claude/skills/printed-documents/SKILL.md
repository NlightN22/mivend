---
name: printed-documents
description: Mandatory before adding or changing any printed legally significant or numbered form (contract form, annex, supplementary agreement, rebate form, special-terms form, any later contract-like PDF) or the way a print is issued, stored or verified. Every print is an immutable issued document with a QR on every page.
---

# Printed documents (#548, owner 2026-12-31)

Related: `document-language` (which body prints), `object-store-files` (where the PDF lives), `email-templates` (same language chain).

## The rule

A legally significant or numbered printed form is an **issued document**:

- **Own identity.** Its own `uuid` (assigned before the render) and its own human number (database sequence, digits only), both on its record row.
- **Stored PDF.** The PDF is kept in the private files bucket (`${S3_BUCKET}-files`); the stored file is what is shown later, never a new render of a newer template.
- **Record.** The row keeps `language`, `bodySha256` (the approved body that printed) and `contentSha256` (the issued PDF). Rows from before the QR have these null.
- **QR on every page.** The page footer carries the payload `mv1:<uuid>:<number>:<hash8>` (`hash8` = first eight characters of `bodySha256`): text only, no link, no personal data. It is added by the one renderer (`DocumentTemplatePdfService.renderIssued`, footer template in a reserved bottom margin); a body never draws it itself.
- **A reprint is a new document.** After a template change a print gets a new uuid and number; the old one stays valid for its own scan. There is no template history to look up: the record is the history.
- **Scans verify against issued documents**, never against templates: a scanned code is looked up by uuid, then number and `hash8` are compared with the record.
- **Language.** One resolver (`document-language`); the Russian text is binding and an English body says so in one clause.

## Adding a new kind

1. Add the kind to `TEMPLATE_KINDS` with its placeholders (`document-language`), both bodies (`ru`, `en`) uploaded and approved.
2. Print through `renderIssued(ctx, kind, values, language, { uuid, number })` (or the `RebateDocumentRenderPort` for kinds that live below the documents plugin); never call `renderUntrustedPdf` directly. Generate the uuid first, then the number, then render, then store the file, then save the row (remove the file if the save fails).
3. The issued-document entity has `extends UuidEntity`, `number`, `fileKey`, `language`, `bodySha256`, `contentSha256`; add the kind to `ENTITY_OF_KIND` in `printed-documents-guard.test.ts` (the guard fails the build otherwise).
4. Tests: the row stores the language and both hashes and the uuid it was rendered under; a repeat print makes a new row; the file is served only through the access check of its owner entity (`object-store-files`).
5. Put the kind in the `docs/printed-documents.md` list.

## Audit checklist

- [ ] Uuid and number exist before the render and are the ones in the QR and on the row.
- [ ] The kind prints only through `renderIssued`; no other `renderUntrustedPdf` caller.
- [ ] The row keeps `language`, `bodySha256`, `contentSha256`; the PDF is in the private bucket.
- [ ] A reprint creates a new row; a stored file is never re-rendered.
- [ ] The guard test lists the kind; no company names, no body text in the repo, tests or docs.
