# Signed-scan verification and the signed-copy rollout (#548 B)

Design note with the test plan, written before any code. Rule text of the order check stays in
`docs/order-contracts.md` (check 4, `contract.signed-copy-required`); the printed records and the QR are in
`docs/printed-documents.md`; client-form contracts in `docs/client-form-contracts.md`. Owner decisions (2027-01-01,
relayed): verification of an uploaded scan is wanted; the signed-copy policy row ships as **one month of warning**, a
**Work notification two weeks before the block starts**, then the block; the schedule is **data in the policy row**
(warn-from, block-from); the row is **not enabled in prod**, the owner sets the dates.

Three slices, each its own audit: **B1** verification on upload, **B2** the schedule in the policy row, **B3** the
Work notice.

## B1. Verification on upload

**Built** (`documents/src/scan-verification/`, columns on `contract_file`, the confirm dialog of the contract files modal).
The status words stored are `pending`, `found`, `partial`, `mismatch`, `no-code`, `unreadable`. Scope of the lookup: the
issued contract forms (`contract_document`); scans of other issued kinds are read and reported as `mismatch`
(`document-unknown`) until a later slice extends the lookup. The upload announces itself with
`ContractFileUploadedEvent` (counterparty), the worker of the documents plugin runs the job `contract-scan-verify`.

What it is: a read-only **aid for the staff member who confirms the scan**. It never confirms, never blocks and never
judges a handwritten signature; the confirmation stays human (`ContractFileConfirmService`).

- **When.** `upload` stores the file as today and marks the row `verification = pending`; a job of the worker process
  (`contract-file-verify`, a Vendure job, not the request) renders and reads it. The upload request never waits for
  rendering. A file that is not a PDF or image the reader supports, too large, or unreadable ends as `unreadable`.
- **Reading.** Each page of the scan is rendered (PDF pages by a PDF renderer, PNG/JPEG as one page) and searched for
  a QR code; the text is parsed as `mv1:<uuid>:<number>:<hash8>`. Limits: at most 30 pages, a fixed render scale, a
  time budget per file; exceeding one ends as `unreadable` with the reason, never an open-ended job.
- **Matching** (all against the issued records `contract_document`, never a template):
    1. `document-found`: the uuid is a `contract_document` of **this contract** (for an amendment file: bound to that
       amendment); a uuid of another contract is `other-contract`.
    2. `number-matches`: the printed number equals the record's number.
    3. `hash-matches`: `hash8` equals the first eight characters of the record's `bodySha256` (old rows without the hash
       can only be `document-found`).
    4. `pages-match`: the number of scan pages equals the page count of the stored issued PDF (read from the private
       bucket when needed; a difference is a warning, a scan may carry extra pages).
    5. `single-document`: every QR found on every page names the same document; pages without a code are counted
       (`pagesWithoutCode`).
- **Result** is stored on the file row: `verificationStatus` (`pending`, `matched`, `partial`, `mismatch`, `no-code`,
  `unreadable`), `verifiedAt`, `verifiedDocumentUuid` and a small `verificationFacts` jsonb (pages, pagesWithoutCode,
  the failed rules). Statuses: `matched` = rules 1 to 3 and 5 hold and pages match; `partial` = the document is found
  but pages or coverage differ; `mismatch` = a code names another document, contract or hash; `no-code` = readable
  but no code (an old form, a client-form document, a poor scan). Additive migration (nullable columns).
- **What staff see.** The confirm dialog and the file row show the result in words with the reason (ru and en, by
  code, never raw ids) and the issued document number that was found. The word is "document found", never "matched
  or verified", and one line says that **the signature itself is not checked** (ru and en), so a result is never read
  as "signed". Confirmation is allowed in every status: the
  result informs, a `mismatch` asks for an explicit tick "I checked the document myself" recorded with the
  confirmation. Client-form files are never expected to match (`no-code` is normal for them).
- **Deliberately not built** (reported as omissions): detecting an empty signature area (the body is an owner-edited
  template, there is no fixed geometry of a signature block to compare against; the human check covers it), OCR or a
  vision model for requisites (the owner said later).
- **Libraries (chosen by measurement).** `pdfjs-dist` (legacy build, Apache-2.0) renders PDF pages, `@napi-rs/canvas`
  (MIT, prebuilt glibc binary, the runner is `node:22-slim`) holds the pixels and decodes PNG/JPEG, `zxing-wasm` (MIT,
  WASM, no native decoder) reads the code. `jsqr` (no release since 2019) was measured against it on synthetic scans of
  a 17 mm code in the page footer (150 dpi unless noted): clean 200/150/100 dpi both read; low contrast both read;
  rotation 3, 8 and 15 degrees both read; blurred both read; **added noise: jsqr fails (3.2 s), zxing reads (28 ms);
  thin print: jsqr fails, zxing reads**; zxing is 5 to 10 times faster on a normal page. Versions are pinned
  (`pdfjs-dist@6.5.438`, `zxing-wasm@3.1.9`, `@napi-rs/canvas@1.2.1`). pdfjs is ESM only; the server compiles to
  CommonJS and loads it with `require` of the `.mjs` (supported by the Node 22.12+ runtime, which the image pins);
  a test runs in the built image, never only in ts-node.
- **Untrusted input.** pdf.js runs with `isEvalSupported: false`, `useSystemFonts: false`, `disableFontFace: true`, no
  worker fetch, no remote resources; a page is rendered at a fixed 150 dpi and refused when `width * height` exceeds a
  cap (memory bound with the 30-page limit); a time budget per file, applied to the open and to every page (a hung render cannot be cancelled, the job stops waiting for
  it and ends as `unreadable` with `timeout`). A smoke test renders and reads one page in the
  built runner image (install and licence notice of the bundled Skia binary added to the image licences file).
- **Confirming before the result.** Staff may confirm while the status is still `pending`; the result is advisory, so a
  `mismatch` that lands afterwards is shown on the file but asks for no tick (accepted: the confirmation is the human
  check, the code read only helps it).
- **Concurrency and idempotency.** The job is keyed by the file uuid and re-runnable: it takes the row lock, skips a
  row that is no longer `pending`, and writes the result in one update. A second upload of the same bytes reuses the
  existing row (sha256 already), so no second job. A replaced scan removes the old row and its result with it.
  **Invariant:** the job writes a result only when the row still has the file uuid AND the sha256 it rendered, so a
  result computed for replaced bytes is never stored.

## B2. The schedule in the policy row

A `check_policy` row gets two nullable dates, `warnFrom` and `blockFrom` (generic to any check, not a flag of this one):

| Today                                  | Effect of an enabled row                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| before `warnFrom` (when set)           | the provider is skipped, as for a disabled row                               |
| from `warnFrom`, before `blockFrom`    | the consequence is capped at `warn` (a weaker configured one, `info`, stays) |
| from `blockFrom` (or `blockFrom` null) | the configured consequence applies                                           |

Both null = today's behaviour (no change for any existing row). Dates are days in the process zone (`localIsoDay`,
the same as contract terms). The schedule is applied in **one place**: after the row is loaded and **before**
`enforceHard`, so `runChecks`, `resolve` and the policies list read one rule. Constraints:

- A **hard provider** at a gating stage (forced `enabled` and at least `hold`, `check-policy.service.ts`) **refuses a
  schedule** with a named error at write; the schedule can never skip or soften a hard control. The signed-copy check
  is not hard.
- The cap to `warn` needs `warn` in the subject type's `allowedConsequences`/`stageConsequences` at that stage; the
  registry refuses a schedule at write for a stage that does not allow it, otherwise the cap would be a silent no-op.
- `blockFrom` earlier than `warnFrom` is refused; a schedule on a disabled row changes nothing (a date never turns a
  row on); editing records `check_policy_history` like any change.
- The policies list shows the **effective state today** per row (skipped until a date, capped at warn, as
  configured), so the page does not show a consequence that is not in force.
- The editor shows two date fields and "apply to all stages of this check" (`setCheckSchedule`, one call, all stages validated before the first write). The `contract.signed-copy-required` rows
  stay `enabled = false` in prod: no migration enables them, the owner sets the dates and the switch.

## B3. The Work notice before the block

**Built** (`external-approvals/src/signed-copy-notice/`, table `external_signed_copy_notice_task`, type
`contract.signed-copy-block-soon`, Work contract 9.3.0). Registered as a notification type: no enabling date in System
settings, nothing is sent; the owner sets it, never a migration. The same row rules as the other Work tasks (outbox row,
sender, closing message from Work).

- **Window.** For each enabled `contract.signed-copy-required` policy row with `blockFrom`, from 14 days before that date
  until the day before it.
- **Count.** Active customer contracts of active counterparties with no confirmed scan (the register's `scanConfirmed`),
  in one bounded query grouped by recipient.
- **Recipient.** The counterparty's responsible manager. A manager who is switched off, or none, goes to the nearest head
  up the reporting hierarchy, else the top of it: a contract is never left without a recipient.
- **One task per (recipient, `blockFrom`)**, business key `<ERP id>:<date>`; a closed pair is never reopened. The task
  carries the date, the number of contracts and one link to the register filtered to `scanConfirmed = no`; the number
  is the count at opening, not updated.
- **No manager address.** Without an https `MANAGER_PUBLIC_URL` nothing is planned, and the closing pass is skipped too, so an
  open reminder stays open until the address is fixed; the fault is logged as an error (Work refuses the task without its link).
- **Closing.** A closing revision when the recipient has no such contract left or the block date has come; Work closing
  it by hand marks the row closed.

## Test plan

- **Changed behavior:** uploaded scans get a verification result; policy rows can carry a warn/block schedule; a
  reminder task exists before the block.
- **Invariants:** verification never confirms and never blocks; a result belongs to the file row it was computed for;
  a code of another contract never matches; a row without dates behaves exactly as before; a policy date never turns
  a disabled row on.
- **Scope and ownership:** results are read through the existing contract-file visibility (counterparty scope); the
  job reads only the file and issued records of its own contract; the notice goes only to the counterparty's own
  manager or head.
- **Failure modes:** corrupt or huge PDF, a PDF with no pages, a photo with a skewed code, a code of the right format
  with the wrong hash, a stored PDF missing from the bucket, the job running twice, the worker killed between render
  and write, the replaced scan while its job runs.
- **Patterns:** idempotency and retry (job keyed by file uuid), atomicity of the result write, scope, authorisation
  (who may see the result), partial failure (bucket read fails: `unreadable`, retried by the next upload only).
- **Placement.** Unit: the code parser, the matching rules over fixtures (matched, partial, mismatch, no-code), the
  date arithmetic of the schedule (every row of the table above, boundary days in the process zone, null dates, reversed
  dates, a disabled row stays disabled, `info` stays `info`, a hard provider at a gating stage is refused, a stage
  that does not allow `warn` fails the registry validation), the
  notice plan (open/skip/close, like `planWarning`). Integration (real Postgres and bucket fake): a printed issued
  document is rendered to PDF with the real print service, turned into a scan fixture (PDF and PNG) and verified end
  to end; the job idempotency and the replaced-scan race; `check_policy` dates through `runChecks` at each side of
  both dates; the notice planner over seeded contracts, one task per manager. Access: the result field is visible only
  with the contract. Component: the confirm dialog shows each status in ru and en (no raw ids) and requires the tick
  on `mismatch`. E2E: none new (the checks are below the UI); the policies page date fields get one manager spec in
  the existing policies group.
- **Reused:** `contract-file-confirm.int.test.ts` fixtures, the print service tests that already render issued PDFs,
  `order-signed-copy.int.test.ts` for the check itself, `plan-review` planner tests as the notice template.
- **Omissions:** empty-signature-area detection and OCR (see B1); handwritten-signature authenticity (never
  automatic); verification of an ERP-delivered scan (they arrive already confirmed or stay a warning).
