# Environment variables

The one list of every variable the code, the compose files, the images and the backup scripts read. Each name has one
row; `apps/server/src/__tests__/unit/env-reference.test.ts` fails when a variable read in production code has no row
or two, when a documented or templated name is read by nothing, or when the "Production compose" column is wrong.

"Production compose" says whether `infrastructure/docker/docker-compose.yml` uses the name. "no" means that setting it
in the production env file has no effect: the production value is the code default (or the name is for development,
tests or the image only). "unset" in the Default column means the feature or override is off.
Values and contour rules: [environments.md](environments.md), [deployment.md](deployment.md).

## Instance, server and database

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `INSTANCE_TYPE` | `branch` | yes | `central` or `branch`. |
| `INSTANCE_ID` | `central` | yes | Unique instance id used by hub and branch sync. |
| `INSTANCE_NUMBER_CODE` | none, required | yes | Exactly 3 digits; prefix of document numbers (identifiers.md). |
| `NODE_ENV` | unset | yes | `production` turns on migrations instead of schema sync, required secrets and the locale check. |
| `PORT` | `3000` | yes | API listen port. |
| `API_HOSTNAME` | loopback outside production | no | Listen address of the API. |
| `DB_HOST` | `localhost` | yes | Postgres host. |
| `DB_PORT` | `5432` | yes | Postgres port. |
| `DB_USERNAME` | `postgres` | yes | Database user. |
| `DB_PASSWORD` | `postgres` | yes | Database password (secret). |
| `DB_NAME` | `mivend` | yes | Database name, different per contour. |
| `DB_EXPECTED_LOCALE` | none, required in production | yes | ICU locale checked at boot; compose fills it from `DB_ICU_LOCALE`. |
| `DB_POOL_SIZE` | `10` | yes | Connection pool size per process. |
| `DB_POOL_ACQUIRE_TIMEOUT_MS` | `15000` | yes | Wait for a pool connection before the request fails. |
| `BOOTSTRAP_LOCK_TIMEOUT_MS` | `300000` | yes | Wait for another process to finish bootstrap. |
| `BOOTSTRAP_BRANCH_NAMES` | `Main` | yes | Comma-separated branches created at bootstrap; the first is the default. |
| `DEFAULT_PRICE_TYPE_CODE` | `RETAIL` | no | Price type used when none is assigned. |
| `DEFAULT_CURRENCY_CODE` | `RUB` | no | Currency of bootstrapped entities. |
| `RABBITMQ_URL` | unset | yes | Broker of the hub and branch sync (secret: holds the password). |
| `SLOW_REQUEST_LOG_MS` | `500` | yes | GraphQL operations slower than this are logged. |
| `EVENT_LOOP_LAG_LOG_MS` | `1000` | yes | Event loop lag that is logged. |
| `PDF_BROWSER_IDLE_MS` | `300000` | no | Tuning knob: idle time before the PDF browser closes. |
| `PUPPETEER_EXECUTABLE_PATH` | bundled browser | no | Chromium path; set by the server image. |
| `SUPERADMIN_USERNAME` | `superadmin` | yes | First administrator login. |
| `SUPERADMIN_PASSWORD` | `superadmin` | yes | First administrator password (secret; the placeholder is refused in production). |


## Sign-in, sessions and web security

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `COOKIE_SECRET` | dev value outside production | yes | Signs the auth cookie (secret), same for every process. |
| `SESSION_DURATION` | `30d` | no | Server-side session lifetime. |
| `SESSION_MAX_ACTIVE_CUSTOMER` | `2` | yes | Active sessions per customer; local templates use 20. |
| `SESSION_MAX_ACTIVE_STAFF` | `3` | yes | Active sessions per administrator; local templates use 20. |
| `SESSION_DAILY_RESET_ENABLED` | `false` | yes | End all sessions once a day. |
| `SESSION_DAILY_RESET_HOUR` | `3` | yes | Hour of that reset, 0-23, in the process time zone. |
| `SESSION_KNOWN_DEVICE_RETENTION_DAYS` | `400` | yes | How long a sign-in device is remembered. |
| `TWO_FACTOR_REQUIRED` | `false` | yes | Mandatory one-time code (two-factor.md). |
| `TWO_FACTOR_ENCRYPTION_KEY` | derived from `COOKIE_SECRET` | yes | 64 hex characters (secret). |
| `OIDC_ISSUER_URL` | unset | yes | Staff OpenID Connect issuer; unset with the other client values disables it. |
| `OIDC_CLIENT_ID` | unset | yes | Client id. |
| `OIDC_CLIENT_SECRET` | unset | yes | Client secret (secret). |
| `OIDC_REDIRECT_URI` | `MANAGER_PUBLIC_URL` + `/oidc/callback` | yes | Redirect URI when it differs from the default. |
| `TRUSTED_PROXY_HOPS` | `2` | yes | Proxies in front of the server, shared default of the two names below. |
| `SIGN_IN_TRUSTED_PROXY_HOPS` | `TRUSTED_PROXY_HOPS` | yes | Override for sign-in protection and legal documents. |
| `SEARCH_TRUSTED_PROXY_HOPS` | `TRUSTED_PROXY_HOPS` | no | Override for the search end-user id. |
| `SIGN_IN_THROTTLE_ENABLED` | `false` | yes | Sign-in throttle (deployment.md "Sign-in protection"). |
| `SIGN_IN_THROTTLE_LOGIN_IP_THRESHOLD` | `5` | yes | Failures of a login from one address before the lock. |
| `SIGN_IN_THROTTLE_LOGIN_THRESHOLD` | `50` | yes | Failures of a login from any address before the lock. |
| `SIGN_IN_THROTTLE_BASE_LOCK_SECONDS` | `30` | yes | First lock. |
| `SIGN_IN_THROTTLE_MAX_LOCK_SECONDS` | `900` | yes | Longest lock. |
| `SIGN_IN_THROTTLE_RESET_AFTER_SECONDS` | `3600` | yes | Quiet time after which a counter restarts. |
| `SIGN_IN_CAPTCHA_AFTER_FAILURES` | `3` | yes | Failures before the CAPTCHA is required. |
| `CAPTCHA_PROVIDER` | unset | yes | `widget` enables the CAPTCHA and requires the five names below. |
| `CAPTCHA_SITE_KEY` | unset | yes | Public widget key. |
| `CAPTCHA_SECRET_KEY` | unset | yes | Verification secret (secret). |
| `CAPTCHA_SCRIPT_URL` | unset | yes | Widget script, https. |
| `CAPTCHA_VERIFY_URL` | unset | yes | Verification endpoint. |
| `CAPTCHA_WIDGET_GLOBAL` | unset | yes | Global object the script defines. |
| `PASSWORD_BREACH_CHECK_ENABLED` | `false` | yes | Breached-password check. |
| `PASSWORD_BREACH_API_URL` | unset | yes | Range service, required when the check is on. |
| `PASSWORD_BREACH_TIMEOUT_MS` | `3000` | yes | Lookup timeout. |
| `CORS_ALLOWED_ORIGINS` | unset (no CORS) | yes | Explicit origins allowed with credentials. |


## Public URLs, site identity, mail and legal documents

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `MANAGER_PUBLIC_URL` | unset | yes | Manager portal URL, base of staff links. |
| `EXTERNAL_APPROVALS_LINK_BASE_URL` | `MANAGER_PUBLIC_URL` | no | https base of the page links in approval requests only; the e2e stack sets an https value. |
| `STOREFRONT_PUBLIC_URL` | unset | yes | Storefront URL, base of customer links and acting sessions. |
| `DASHBOARD_PUBLIC_URL` | unset | yes | Admin dashboard URL shown in mails. |
| `SITE_NAME` | `Shop` | yes | Mail sender name and page title. |
| `SITE_FAVICON_URL` | built-in icon | yes | Favicon of the portals. |
| `SITE_DEFAULT_LANGUAGE` | `en` | yes | Last-resort mail and document language, `en` or `ru`. |
| `EMAIL_TRANSPORT` | `file` outside production, required in it | yes | `smtp` or `file`. |
| `EMAIL_SMTP_HOST` | unset | yes | Required with `smtp`. |
| `EMAIL_SMTP_PORT` | unset | yes | Required with `smtp`. |
| `EMAIL_SMTP_SECURE` | unset | yes | `starttls` or `tls`, required with `smtp`. |
| `EMAIL_SMTP_USER` | unset | yes | Required with `smtp`. |
| `EMAIL_SMTP_PASSWORD` | unset | yes | Required with `smtp` (secret). |
| `EMAIL_FROM_ADDRESS` | `noreply@localhost` with `file` | yes | Sender address, required with `smtp`. |
| `EMAIL_FOOTER_TEXT` | generic text | yes | Mail footer line. |
| `LEGAL_OPERATOR_NAME` | unset | yes | Requisite of the legal documents (legal-documents.md). |
| `LEGAL_OPERATOR_STATUS` | individual, in Russian | yes | Optional requisite. |
| `LEGAL_CONTACT_EMAIL` | unset | yes | Contact requisite. |
| `LEGAL_JURISDICTION` | Russian Federation, in Russian | yes | Optional requisite. |
| `LEGAL_FALLBACK_LOCALE` | `ru` | no | Locale of a document without a translation. |


## Files, search and map

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `S3_ENDPOINT` | none, required (production compose: `http://storage-garage:3900`) | yes | Object store endpoint; production uses the shared storage cluster. |
| `S3_REGION` | `garage` | no | Object store region. |
| `S3_BUCKET` | none, required | yes | Public asset bucket; private files use `<bucket>-files`. |
| `S3_ACCESS_KEY_ID` | none, required | yes | Object store key id. |
| `S3_SECRET_ACCESS_KEY` | none, required | yes | Object store secret (secret). |
| `S3_FORCE_PATH_STYLE` | `true` | no | Tuning knob: `false` for virtual-host style stores. |
| `ASSET_URL_PREFIX` | derived from the request | no | Tuning knob: fixed prefix of asset URLs. |
| `SEARCH_BACKEND` | `internal` | yes | `internal` (Elasticsearch) or `external` (search service). |
| `ELASTICSEARCH_HOST` | `http://localhost:9200` | yes | Elasticsearch of the internal backend. |
| `ELASTICSEARCH_INDEX_PREFIX` | unset | no | Index prefix; set by the e2e stack. |
| `E2E_VITE_WARMUP` | unset | no | Set by the e2e stack: both Vite portals pre-transform their page modules at start, so a first visit to a route does not outlast a spec's load wait. |
| `SEARCH_SERVICE_URL` | unset | yes | Search service, required with `external`. |
| `SEARCH_SERVICE_API_KEY_PUBLIC` | unset | yes | Key for anonymous shoppers, narrow scope (secret). |
| `SEARCH_SERVICE_API_KEY_STOREFRONT` | unset | yes | Key for signed-in shoppers (secret). |
| `SEARCH_SERVICE_API_KEY_MANAGER` | unset | yes | Key for staff (secret). |
| `SEARCH_STAGE_LOG_MS` | `500` | no | A search slower than this many milliseconds logs a warning with the time of each stage. |
| `SEARCH_END_USER_ID_SECRET` | unset | yes | HMAC key of the end-user id (secret). |
| `SEARCH_MAX_OFFSET` | `1900` | no | Deepest search page offset. |
| `CONSISTENCY_SEARCH_SERVICE_ENABLED` | `false` | yes | Poll the search service drift report (consistency-reports.md). |
| `CONSISTENCY_SEARCH_SERVICE_URL` | `SEARCH_SERVICE_URL` | yes | Report provider. |
| `CONSISTENCY_SEARCH_SERVICE_API_KEY` | unset | yes | Separate read-only key (secret). |
| `CONSISTENCY_SEARCH_SERVICE_CHECK_INTERVAL_MS` | `21600000` | no | Expected interval of the provider pass. |
| `CONSISTENCY_RETENTION_DAYS` | `90` | no | Age at which resolved reports are deleted. |
| `ADDRESS_SUGGEST_URL` | unset | yes | Address suggestions endpoint. |
| `ADDRESS_SUGGEST_API_KEY` | unset | yes | Its key (secret). |
| `GEO_PROVIDERS` | unset (off) | yes | Enabled map providers (environments.md "Geo provider"). |
| `GEO_DEFAULT_PROVIDER` | first enabled | yes | Default provider. |
| `GEO_DEFAULT_CENTER_LAT` | unset | yes | Map start latitude. |
| `GEO_DEFAULT_CENTER_LNG` | unset | yes | Map start longitude. |
| `GEO_DEFAULT_ZOOM` | unset | yes | Map start zoom. |
| `GEO_PROVIDER_USER_AGENT` | `mivend-geo` | yes | User-Agent for the open geocoder. |
| `GEO_PROVIDER_A_BROWSER_KEY` | unset | yes | Origin-restricted browser key. |
| `GEO_PROVIDER_B_BROWSER_KEY` | unset | yes | Origin-restricted browser key. |
| `GEO_PROVIDER_A_BROWSER_SUGGEST_KEY` | unset | yes | Browser key of the type-ahead. |
| `GEO_PROVIDER_A_BROWSER_SEARCH_KEY` | unset | yes | Browser key of coordinate lookup. |
| `GEO_PROVIDER_A_BROWSER_HOST` | adapter default | yes | Domain suffix of the map script host. |
| `GEO_OPEN_URL` | public instance | yes | Own endpoint of the open geocoder. |

Dynamic names: for a provider key in `GEO_PROVIDERS` (upper case, `-` as `_`) the server reads `GEO_<PROVIDER>_URL`,
`GEO_<PROVIDER>_BROWSER_KEY` and returns every other `GEO_<PROVIDER>_BROWSER_<NAME>` to the browser, so never put a
server secret under that prefix.


## ERP exchange and external services

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `INTEGRATION_KAFKA_ENABLED` | `false` | yes | Connect to the Integration Service broker (central only). |
| `LIMIT_RECONCILE_ENABLED` | `false` | yes | Scheduled task that restores mivend's credit limit and term on a contract when the ERP echoed another value, 15-minute batches (central only; stays off until the owner allows the first revert). |
| `INTEGRATION_KAFKA_BROKERS` | `localhost:9094` | yes | Comma-separated brokers. |
| `INTEGRATION_KAFKA_CLIENT_ID` | local id while disabled | yes | Producer client id, required when enabled. |
| `INTEGRATION_KAFKA_CONSUMER_CLIENT_ID` | local id while disabled | yes | Consumer client id, required when enabled. |
| `INTEGRATION_KAFKA_CONSUMER_GROUP_ID` | local id while disabled | yes | Consumer group, required when enabled; changing it resets offsets. |
| `INTEGRATION_KAFKA_SASL_USERNAME` | unset | yes | SASL user. |
| `INTEGRATION_KAFKA_SASL_PASSWORD` | unset | yes | SASL password (secret). |
| `INTEGRATION_KAFKA_CA_PATH` | unset | yes | CA file of the broker. |
| `INTEGRATION_SCHEMA_REGISTRY_URL` | `http://localhost:8081` | yes | Schema registry. |
| `INTEGRATION_SERVICE_BASE_URL` | unset | yes | Reconciliation and ops REST API. |
| `INTEGRATION_SERVICE_API_KEY` | unset | yes | Read key (secret). |
| `INTEGRATION_SERVICE_OPS_API_KEY` | unset | yes | Read-only ops key (secret). |
| `INTEGRATION_RECONCILIATION_HEAL_API_KEY` | unset (dry run) | yes | Replay-scope key (secret). |
| `INTEGRATION_RESYNC_SOURCE_SYSTEM` | none | yes | Source system of resync replay. |
| `INTEGRATION_DEFAULT_VAT_CODE` | unset | yes | ERP VAT code of the default tax category. |
| `POPULAR_RANKING_TTL_MS` | `3600000` | no | How long the stored popular-products ranking is fresh; a stale one is served while it refreshes. The e2e stack sets 1000. |
| `EXCHANGE_HEALTH_POLL_INTERVAL_MS` | `60000` | no | Poll interval of exchange health. |
| `REBATE_ERP_UNANSWERED_DAYS` | `14` | no | Days after which a rebate settlement the ERP has not answered is listed as unanswered (rebate-erp-reconciliation.md). |
| `EVENT_CONTRACTS_REGISTRY_TOKEN` | unset | no | Read-only package registry token (secret). |
| `ANALYTICS_GRPC_ADDRESS` | unset | yes | Analytics service `host:port`. |
| `ANALYTICS_GRPC_KEY_FILE` | unset | yes | Path of its key file. |
| `ANALYTICS_GRPC_INSECURE` | `false` | no | Test knob, ignored in production: plaintext gRPC. |
| `EXTERNAL_APPROVALS_BASE_URL` | unset | yes | Approvals service (external-approvals.md). |
| `EXTERNAL_APPROVALS_API_KEY_FILE` | unset | yes | Path of the API key file. |
| `EXTERNAL_APPROVALS_API_KEY` | unset | no | Inline form of the key (secret), development only. |
| `EXTERNAL_APPROVALS_SOURCE_ID` | `mivend` | yes | Source id the key speaks for. |
| `EXTERNAL_APPROVALS_KAFKA_BROKERS` | unset | yes | Result consumer brokers. |
| `EXTERNAL_APPROVALS_KAFKA_TOPIC` | unset | yes | Result topic. |
| `EXTERNAL_APPROVALS_KAFKA_GROUP_ID` | `mivend-hub-approvals` | yes | Result consumer group. |
| `EXTERNAL_APPROVALS_KAFKA_SSL` | `false` | yes | `true` turns TLS on. |
| `EXTERNAL_APPROVALS_KAFKA_CA_FILE` | unset | yes | CA file. |
| `EXTERNAL_APPROVALS_KAFKA_SASL_MECHANISM` | unset (no SASL) | yes | `plain`, `scram-sha-256` or `scram-sha-512`. |
| `EXTERNAL_APPROVALS_KAFKA_SASL_USERNAME` | unset | yes | SASL user. |
| `EXTERNAL_APPROVALS_KAFKA_SASL_PASSWORD_FILE` | unset | yes | Path of the password file. |
| `EXTERNAL_APPROVALS_KAFKA_SASL_PASSWORD` | unset | no | Inline form of the password (secret), development only. |



## Local-only surfaces and payment methods

Closed by default; rules: environments.md "REST/dev-surface flags".

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `EMAIL_DEV_MAILBOX_ENABLED` | `false` | yes | Serves written mails at `/mailbox`. |
| `API_DOCS_ENABLED` | `false` | yes | Serves Swagger. |
| `ERP_CALLBACK_ENABLED` | `false` | yes | Mounts the simulated ERP callbacks. |
| `ERP_CALLBACK_API_KEY` | unset | no | Key of those routes (secret). |
| `ONLINE_PAYMENT_STUB_ENABLED` | `false` | no | Simulated card payment, refused in production. |
| `OFFLINE_TERMS_ENABLED` | `true` | no | `false` drops the bank-invoice payment method. |


## Frontend development and build

Vite dev servers; the production images are configured by container variables.

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_API_TARGET` | `http://localhost:3000` | API behind the dev proxy. |
| `VITE_PORT` | per portal | Dev server port. |
| `VITE_HOST` | `127.0.0.1` | Dev server listen address. |
| `VITE_ALLOWED_HOSTS` | unset | Host names the dev server accepts. |
| `VITE_MANAGER_URL` | unset | Manager link in a storefront dev server; production uses `MANAGER_PUBLIC_URL`. |


## Compose and containers only

| Variable | Default | Production compose | Meaning |
| --- | --- | --- | --- |
| `IMAGE_TAG` | none, required | yes | Published version of the images. |
| `STOREFRONT_IMAGE_TAG` | `IMAGE_TAG` | yes | Partial release pin. |
| `MANAGER_IMAGE_TAG` | `IMAGE_TAG` | yes | Partial release pin. |
| `DASHBOARD_IMAGE_TAG` | `IMAGE_TAG` | yes | Partial release pin. |
| `POSTGRES_USER` | none, required | yes | Database user; becomes `DB_USERNAME`. |
| `POSTGRES_PASSWORD` | none, required | yes | Database password (secret); becomes `DB_PASSWORD`. |
| `POSTGRES_DB` | none, required | yes | Database; becomes `DB_NAME`. |
| `DB_ICU_LOCALE` | none, required | yes | Locale fixed at database creation. |
| `TZ` | `UTC` | yes | Process time zone. |
| `COMPOSE_PROFILES` | unset | no | `internal-search` starts Elasticsearch. |
| `ES_HEAP` | `512m` | yes | Elasticsearch heap. |
| `SERVER_BIND_ADDRESS` | `127.0.0.1` | yes | Host address of the API port. |
| `STOREFRONT_BIND_ADDRESS` | `127.0.0.1` | yes | Host address of the storefront. |
| `MANAGER_BIND_ADDRESS` | `127.0.0.1` | yes | Host address of the manager portal. |
| `DASHBOARD_BIND_ADDRESS` | `127.0.0.1` | yes | Host address of the dashboard. |
| `SERVER_PORT` | `3000` | yes | Published API port. |
| `STOREFRONT_PORT` | `8004` | yes | Published storefront port. |
| `MANAGER_PORT` | `8005` | yes | Published manager port. |
| `DASHBOARD_PORT` | `8006` | yes | Published dashboard port. |
| `API_TARGET` | `http://server:3000` | yes | API behind a portal container. |
| `LISTEN_PORT` | `80` | no | nginx listen directive of a portal image. |
| `SITE_FAVICON_DEFAULT` | set by the image | no | Fallback icon of a portal image. |
| `TRUSTED_PROXY_CIDR` | `172.16.0.0/12` | yes | Peers allowed to set the client address in nginx. |
| `SERVER_MEM_LIMIT` | `2g` | yes | Memory limit. |
| `SERVER_ADMIN_MEM_LIMIT` | `2g` | yes | Memory limit. |
| `WORKER_MEM_LIMIT` | `2g` | yes | Memory limit. |
| `WORKER_EMAIL_MEM_LIMIT` | `1g` | yes | Memory limit. |
| `POSTGRES_MEM_LIMIT` | `2g` | yes | Memory limit. |
| `POSTGRES_SHM_SIZE` | `1g` | yes | Shared memory of Postgres. |
| `POSTGRES_SHARED_BUFFERS` | `512MB` | yes | Postgres tuning (deployment.md). |
| `POSTGRES_EFFECTIVE_CACHE_SIZE` | `1536MB` | yes | Postgres tuning. |
| `POSTGRES_WORK_MEM` | `8MB` | yes | Postgres tuning. |
| `POSTGRES_MAINTENANCE_WORK_MEM` | `128MB` | yes | Postgres tuning. |
| `POSTGRES_MAX_WAL_SIZE` | `2GB` | yes | Postgres tuning. |
| `MAINTENANCE_CRON` | `0 1 * * *` | yes | Nightly database maintenance. |
| `MAINTENANCE_FULL_TABLES` | unset | yes | Tables to `VACUUM FULL`. |
| `MAINTENANCE_LOCK_TIMEOUT` | `10s` | yes | Lock wait of that pass. |
| `MAINTENANCE_FULL_ATTEMPTS` | `3` | no | Attempts per table. |
| `MAINTENANCE_FULL_RETRY_SECONDS` | `60` | no | Pause between attempts. |
| `KAFKA_TLS_DIR` | `../kafka-tls` | yes | Host directory of the broker CA. |
| `ANALYTICS_KEY_DIR` | `../analytics-keys` | yes | Host directory of the analytics key. |
| `EXTERNAL_APPROVALS_KEY_DIR` | `../external-approvals-keys` | yes | Host directory of approvals secrets. |
| `EXTERNAL_APPROVALS_EXTRA_CA_FILE` | unset | yes | Becomes `NODE_EXTRA_CA_CERTS` of every app process. |


## Backup project

`infrastructure/backup`; `backup.sh` writes its `.env` on the host.

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKUP_HOSTNAME` | none, required | Host name of the archives. |
| `BACKUP_CRON` | `0 5 * * *` | Schedule. |
| `ARCHIVE_PREFIX` | from `BACKUP_HOSTNAME` | Archive name prefix, written by `backup.sh`. |
| `BORG_HOST` | none, required by the setup | Backup server. |
| `BORG_ACCOUNT` | none, required by the setup | Account on it. |
| `BORG_REPOSITORY` | written by `backup.sh` | Repository URL. |
| `BORG_PASSPHRASE` | generated | Repository passphrase (secret). |
| `APPRISE_URL` | none, required | Notification target (secret). |
| `STACK_DIRECTORY` | written by `backup.sh` | Directory of the stack. |
| `DB_USER` | `backup_ro` | Read-only database role of the backup. |
| `DB_DOCKER_NETWORK` | `mv_default` | Docker network of the database. |


## Developer machine

| Variable | Default | Meaning |
| --- | --- | --- |
| `GITHUB_TOKEN` | unset | Personal token in `.env.local` (secret), read by people and scripts outside the repository. |
| `GITHUB_PACKAGES_TOKEN` | unset | Read token of the package registry used by `.npmrc`. |
| `GITHUB_REPOSITORY_OWNER` | repository owner | Image namespace of the dev compose file. |
| `TEST_DB_PORT` | `5434` | Test database port when the default is taken; other test-only names are not listed. |
