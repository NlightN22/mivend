# Contracts on the client's own form (#548 part C)

Status: design note with test plan, not built. Owner decision 2026-12-31: a contract may be signed on the client's own
form (tender); mivend stores the received file, fingerprints it, a staff member confirms the signature and date, and
mivend issues a registration sheet. Printed forms and the QR of our own forms are in `docs/printed-documents.md`.

## What it must do

1. Accept the signed client document as the contract scan (or as an amendment file) and store the SHA-256 of the
   received bytes as its fingerprint.
2. A staff member confirms the signature and the signing date and marks the origin "client form" (or "own form").
3. Issue a registration sheet for the confirmed file: number, QR, the fingerprint, attached to the document.
4. Blocking of orders for a contract without a verified signed copy reads the manual confirmation, never a QR.

## Data

The signed copy is a `contract_file` row (kind scan, or amendment with `amendmentId`); it already holds the uuid, file
name, type, size and uploader. New columns on that row:

| Column | Meaning |
| --- | --- |
| `sha256` | 64 hex characters, computed by the server from the received bytes before any processing; never taken from the client. Null for rows uploaded before this. |
| `origin` | `own-form` or `client-form`; a technical state of the flow, not business data. Null until confirmed. |
| `signedOn` | Date the staff member confirmed on the document (per file, so an amendment has its own date). |
| `confirmedAt`, `confirmedByAdministratorId` | Who confirmed and when. A row is a verified signed copy exactly when `confirmedAt` is set. |

The contract-level `signedOn`, signer name and basis stay as they are and are filled from the confirmation of the
contract's own scan. A correction of the signature date or origin is a new change journal entry plus an update of these
columns under the contract lock, never a silent edit; the sheet already issued stays valid for the file and is not reissued.

The registration sheet is an issued document like the other forms: a `contract_document` row of a new kind
`registration-sheet` with its own uuid and number from the document numbering sequence, the stored PDF key in the
private bucket, and `sourceFileUuid` pointing at the confirmed file. Like every issued print it records `language`,
`bodySha256` (the body that printed) and `contentSha256` (the issued PDF); a reprint is a new document with its own uuid
and number, never an overwrite. The language comes from the single site-language resolver (recipient language, ru
fallback), never stored per counterparty.

The sheet is a kind like every other print (`contract-registration-sheet`) and follows the #547 rule: it ships neutral
default ru and en bodies in the product (a plain registration record, no legal wording, no company data; the English body
names the Russian text as binding), and an approved body uploaded by staff on the print templates page overrides the
default for its language. Nothing else of the kind's text lives in the repository. The sheet names the parties and the contract, the file name and the full SHA-256, the origin, the signing date, who confirmed and
when; bank and signer details of the parties are not placeholders of this kind, so a missing one never blocks it. It carries the QR of slice A on every page with
payload `mv1:<uuid>:<number>:<hash8>`; `hash8` stays the first eight characters of `bodySha256` as for every form
(the file fingerprint is printed in the body, not in the QR). Issuing needs the write scope on the contract (the same
check as confirming); a sheet whose file was later replaced or deleted keeps its `sourceFileUuid` and stays valid for
that file (it is still listed among the contract's printed forms).

## Flow and rules

- **Upload.** The existing contract file upload stores the bytes in the private bucket and the fingerprint in the same
  step. Same bytes for the same contract again: the existing row is returned, nothing is stored twice (idempotent).
  The same fingerprint on another contract is allowed and raises a warning on the card (a copied scan), never a block.
- **Confirm.** One action with the signing date and the origin; refused without a stored file, for a file already
  confirmed, or for a date in the future (compared in the business time zone, not UTC). The confirmation checks the person's right on the contract's counterparty
  scope (same right as uploading the scan) and writes a change journal entry.
- **Issue the sheet.** Only for a confirmed file; one sheet per file (a second call returns the first); never before
  confirmation. The stored PDF is what is shown and downloaded, never a re-render. A different file is a new
  confirmation and a new sheet; the older sheet stays valid for its own file.
- **Amendments.** Same path and the same counterparty scope check, with `amendmentId`: our own supplementary agreement is confirmed like a scan (the QR match
  of part B can help later), the client's own form is confirmed as "client form".
- **Concurrency** (`docs/concurrency.md`): confirm and issue run in one transaction under the file lock
  (`contract-file:<contractId>`), the file re-read under the lock; two staff members confirming the same file at once
  end with one confirmation, the second is refused as already confirmed and the person corrects instead; a second
  sheet call for the same file returns the first sheet.
- **Replacing the scan.** Uploading other bytes replaces the scan and the new one starts unconfirmed, so the contract
  loses its verified state. The journal of the file shows the removal and the card says it; the same bytes return the
  existing row with its confirmation.
- **Verified signed copy.** One predicate, `hasVerifiedSignedCopy(contract)`: a confirmed file of kind scan exists.
  Part B adds automatic checks for own-form files (code, hash, page count) as flags for the human; it does not replace
  the confirmation. The order-blocking switch is the policy row of the check `contract.signed-copy-required` (off by default, turned on by
  the owner on the policies page, `docs/order-contracts.md` check 4); it reads only this predicate, so client-form
  contracts are covered without a QR.
- **Card.** The scan flag stays a warning until the switch; after confirmation the card shows origin, signing date,
  confirmer, fingerprint (short form, copy button for the full one) and the sheet download.
- **Files.** Only types the scan upload already allows; the size limit is the existing one; the fingerprint is computed
  over the raw bytes, so a re-saved PDF is a different file.

## Not decided here

Automatic reading of the scan (OCR, vision) for requisites stays out. A separate right for confirming a signature
(instead of the scan upload right) is not introduced; if the owner wants one later it is a permission change only.

## Test plan

- **Unit:** fingerprint of known bytes; confirmation state rules (no file, already confirmed, future date); the
  `hash8` of the QR payload from a fingerprint; `hasVerifiedSignedCopy` for each state.
- **Integration, real Postgres:** upload stores the SHA-256 and a second identical upload returns the same row;
  confirm sets the columns and a journal entry; two concurrent confirms and two concurrent sheet issues end with one of
  each; issue before confirm is refused; a sheet for a file of another contract is impossible; counterparty scope
  (hidden contract refused, visible one allowed); the fingerprint of the same bytes on another contract raises the
  warning without blocking.
- **Access matrix:** who may upload, confirm and download the sheet per role (issuing needs `ManageContractFiles`; the sheet is downloaded and listed like every contract document, with `ReadCounterparty` on a visible contract); amendment confirmation uses the same scope check; a role without the right is refused.
- **Contract/render:** the issued PDF carries the QR on every page and the fingerprint text; the payload round-trips; the row records language, body and content hashes; the sheet prints in ru and en from its default body, or from an approved upload that overrides it, and records which one (`bodySource`); an unapproved upload refuses the print.
- **E2E:** one smoke path, upload a client-form scan, confirm, download the sheet (staging contour groups, not daytime).
- Deliberately not covered: handwriting authenticity (a human decision by design).
