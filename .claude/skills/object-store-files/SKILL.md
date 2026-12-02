---
name: object-store-files
description: Use before adding or changing anything that stores, serves, generates or uploads a file (PDF, scan, image, export, attachment) in mivend. Every application file lives only in the S3-compatible object store, never on a local or shared volume.
---

# Application files live only in the object store (#442)

- **Only the object store.** Every file the system keeps (product photos, document PDFs, contract scans, any new
  upload or generated file) is an object in the S3-compatible object store. Never a local or shared volume, a mounted
  directory, or `static/` on the container filesystem. A temp file that lives inside one request or job and is deleted
  at its end is fine; nothing another request or instance must read later may stay on disk.
- **No directory settings.** No env variable, plugin option or compose volume that names a directory for files.
  Configuration is the `S3_*` variables only (`docs/environments.md`, "Asset storage"). No switch to keep a
  local path as a fallback.
- **One helper.** Use `createObjectStore()` and the `OBJECT_STORE` token from `packages/shared/src/object-store.ts`
  (put/get/head/delete/list by key, `getStream`, sha256 stored as metadata). Provide it in the plugin
  (`{ provide: OBJECT_STORE, useFactory: () => createObjectStore() }`) and inject it into a thin storage service
  that owns the key scheme. Never build a second S3 client in a plugin.
- **Two buckets, no extra variables.** `S3_BUCKET` is the asset bucket: AssetServerPlugin serves every key of it under `/assets` with no access
  check, so only public photos and Vendure assets go there. Private files (PDFs, scans, any new private file) go to the
  bucket `${S3_BUCKET}-files` (derived by `createObjectStore`, the same key). AssetServerPlugin is configured with
  `S3_BUCKET` only, so it can never read the files bucket. Never configure the files bucket in AssetServerPlugin.
- **Private by default.** Keys are `<kind>/<entity uuid>[.ext]` (uuid validated before the key is built, never a
  user-supplied name or the document number). The bucket is never public. The server checks access first
  (`DocumentPdfAccessService`, `ContractFileReadService` pattern), then streams or returns the bytes; the access rules
  stay in the service layer, not in the storage service.
- **Migration.** Moving files from an old location needs an idempotent script under `infrastructure/scripts/` with a
  dry-run, size and sha256 verification, counts, and no delete of the source; the release steps go to
  `docs/deployment.md` (copy first, final pass with the old release stopped, then deploy). See
  `migrate-files-to-object-store.mjs`.
- **Tests.** Unit tests of a storage service use `createMemoryObjectStore()` from `shared`. An integration test uses
  `createTestObjectBucket()` (a throwaway asset bucket and its `-files` bucket on the dev Garage, one key, removed afterwards) and asserts the object is
  there and that no `fs` write was made (see `document-pdf-object-store.int.test.ts`). Server processes started by
  test harnesses get their own bucket through the same helper. Tests never write to the contour bucket.
