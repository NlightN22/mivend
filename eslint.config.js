import js from '@eslint/js';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import vueParser from 'vue-eslint-parser';
import vueI18n from '@intlify/eslint-plugin-vue-i18n';
import prettierConfig from 'eslint-config-prettier';
import noRawGraphql from './eslint-rules/no-raw-graphql.js';
import outboundConfig from './eslint-rules/outbound-config.js';
import noSyncPaymentProcessing from './eslint-rules/no-sync-payment-processing.js';
import noNullCheckOnPlainProtoScalar from './eslint-rules/no-null-check-on-plain-proto-scalar.js';
import maxCommentLines from './eslint-rules/max-comment-lines.js';
import noSwallowedHandlerError from './eslint-rules/no-swallowed-handler-error.js';
import noRawAdvisoryLock from './eslint-rules/no-raw-advisory-lock.js';
import noRawConnection from './eslint-rules/no-raw-connection.js';
import noUnguardedPageCount from './eslint-rules/no-unguarded-page-count.js';
import noUnboundedQuery from './eslint-rules/no-unbounded-query.js';
import noOwnHierarchyWalk from './eslint-rules/no-own-hierarchy-walk.js';

const pgPaths = ['pg', 'pg-pool'].map(name => ({
    name,
    message:
        'Do not open your own pg connection in a plugin: use the TypeORM/Vendure connection, which gets the UTC type parser and session zone from apps/server/src/pg-utc.ts. If a direct connection is truly needed, ask the maintainers and see pg-utc.ts (no shared helper exists yet).',
}));
const amqpPaths = ['amqplib', 'amqp-connection-manager'].map(name => ({
    name,
    message:
        'RabbitMQ is owned exclusively by plugin-sync (AGENTS.md sync rule #5). Publish/subscribe via Vendure EventBus instead.',
}));
const erpAdapterPatterns = [
    {
        group: [
            '**/erp-adapter.interface',
            '**/erp-adapter.stub',
            '@mivend/plugin-sync/**/erp-adapter*',
        ],
        message:
            'The ERP adapter is owned exclusively by plugin-sync (AGENTS.md sync rule #6 — branches never call the ERP). Only plugin-sync may import it.',
    },
];

export default [
    js.configs.recommended,
    {
        files: ['**/*.ts'],
        languageOptions: {
            parser: tsParser,
        },
        plugins: {
            '@typescript-eslint': tsPlugin,
            // Own namespace, not `local` — that key is redefined per-block further down for
            // narrower rules, and flat config rejects two different plugin objects registered
            // under the same key across overlapping file globs.
            mivend: { rules: { 'max-comment-lines': maxCommentLines } },
        },
        rules: {
            ...tsPlugin.configs.recommended.rules,
            // 'warn': large pre-existing backlog of longer comments — a nudge, not a rewrite gate.
            // .ts only (no .vue ESLint parser configured here), so <script setup> isn't covered.
            'mivend/max-comment-lines': 'warn',
            '@typescript-eslint/no-explicit-any': 'error',
            // allowExpressions: true is typescript-eslint's documented exemption for function
            // expressions that aren't part of a declaration (e.g. vue-router's
            // `component: () => import('...')` lazy routes, array/object literal callbacks) —
            // https://typescript-eslint.io/rules/explicit-function-return-type/. Named function
            // declarations and const-assigned arrow functions (the codebase's actual style for
            // exported/reusable functions) still require an explicit return type.
            '@typescript-eslint/explicit-function-return-type': [
                'warn',
                { allowExpressions: true },
            ],
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
            'no-undef': 'off',
        },
    },
    // Every Vendure `EventBus.ofType(X).subscribe(fn)` call in backend code must go through
    // `subscribeAndLog()` (packages/shared/src/vendure-events.ts) or `registerOutboxProducer()`
    // (packages/plugins/sync/src/producer-registry.ts, itself built on subscribeAndLog) —
    // never called directly. A bare `.subscribe(event => { void handler(event); })` makes any
    // rejection inside `handler` completely invisible (EventBus.publish() never awaits a
    // non-blocking subscriber), which is exactly how a real bug
    // (`ReservationService.setOrderReservationState` throwing on every call) went unnoticed
    // through multiple sessions — see docs/ai/PROJECT_CONTEXT.md, 2026-07-15. An audit that day
    // found the same gap in 4 more places across the codebase, all fixed the same way.
    {
        files: ['packages/plugins/**/*.ts', 'apps/server/**/*.ts'],
        ignores: [
            '**/*.test.ts',
            '**/__tests__/**',
            // The implementation itself is the one place allowed to call the real chain.
            'packages/shared/src/vendure-events.ts',
        ],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-restricted-syntax': [
                'error',
                {
                    selector:
                        "CallExpression[callee.property.name='subscribe'][callee.object.callee.property.name='ofType']",
                    message:
                        "Don't call eventBus.ofType(X).subscribe(fn) directly — an error inside fn is silently swallowed (EventBus.publish() never awaits non-blocking subscribers). Use subscribeAndLog() from 'shared' (or registerOutboxProducer() in plugin-sync) instead.",
                },
            ],
        },
    },
    // "One entity, one owning service" — any entity documented as having a single designated
    // writer/reader (read-model/projection tables, see AGENTS.md "Pagination"; generic
    // shared-infrastructure tables like the audit trail below) must only ever be imported by
    // that owning file, so it can't silently drift out of sync via a one-off write or an
    // unscoped query from somewhere else. Add a block here whenever a new such entity is
    // introduced; `ignores` lists every file allowed to import it (usually the owning service,
    // plus its resolver if the resolver only uses the entity for return-type annotations).
    {
        files: ['packages/plugins/price-entry/src/**/*.ts'],
        ignores: [
            'packages/plugins/price-entry/src/discount-registry.service.ts',
            // Only imports DiscountRegistryEntry for return-type annotations, never
            // queries/writes it directly — all access goes through DiscountRegistryService.
            'packages/plugins/price-entry/src/discount-registry.resolver.ts',
            // @VendurePlugin's `entities: [...]` array requires the class reference itself.
            'packages/plugins/price-entry/src/price-entry.plugin.ts',
        ],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['**/discount-registry-entry.entity'],
                            message:
                                'DiscountRegistryEntry is a read-model/projection — only discount-registry.service.ts may import it. Add a method to DiscountRegistryService instead.',
                        },
                    ],
                },
            ],
        },
    },
    // EntityVersion (the generic audit-trail table any plugin can write to via
    // VersioningService.recordChange()) — same "one owning service" shape as above, already
    // documented as a convention in AGENTS.md; now also enforced.
    {
        files: ['packages/plugins/versioning/src/**/*.ts'],
        ignores: [
            'packages/plugins/versioning/src/versioning.service.ts',
            // Only imports EntityVersion for return-type annotations, never queries/writes it
            // directly — all access goes through VersioningService.
            'packages/plugins/versioning/src/versioning.resolver.ts',
            // @VendurePlugin's `entities: [...]` array requires the class reference itself.
            'packages/plugins/versioning/src/versioning.plugin.ts',
        ],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: ['**/entity-version.entity'],
                            message:
                                'EntityVersion is shared audit-trail infrastructure — only VersioningService may import it. Call VersioningService.recordChange()/findForEntities() instead.',
                        },
                    ],
                },
            ],
        },
    },
    // AGENTS.md sync rules #5/#6: "plugin-sync owns RabbitMQ and the ERP adapter — nothing else
    // touches them" / "Branches never call the ERP." Other plugins publish/subscribe via
    // Vendure's EventBus instead. Enforced here rather than left to review, since an accidental
    // `import * as amqplib from 'amqplib'` or a direct ErpAdapter import elsewhere would compile
    // and run fine — nothing else would catch the boundary violation.
    {
        files: ['packages/plugins/**/*.ts', 'apps/server/**/*.ts'],
        ignores: ['packages/plugins/sync/**', '**/*.test.ts', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-restricted-imports': ['error', { paths: amqpPaths, patterns: erpAdapterPatterns }],
        },
    },
    // pg/pg-pool in plugin source bypass the UTC parser and session zone (apps/server/src/pg-utc.ts).
    // notification's LISTEN/NOTIFY clients read no timestamps; they are the only accepted exception.
    // Repeats the amqp/ERP restrictions: a later block overrides an earlier no-restricted-imports.
    {
        files: ['packages/plugins/*/src/**/*.ts'],
        ignores: [
            'packages/plugins/sync/**',
            '**/*.test.ts',
            '**/__tests__/**',
            'packages/plugins/notification/src/notification-pub-sub.ts',
            'packages/plugins/notification/src/notification-pg-pub-sub.ts',
        ],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: {
            'no-restricted-imports': [
                'error',
                { paths: [...pgPaths, ...amqpPaths], patterns: erpAdapterPatterns },
            ],
        },
    },
    {
        files: ['packages/plugins/sync/src/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: { '@typescript-eslint': tsPlugin },
        rules: { 'no-restricted-imports': ['error', { paths: pgPaths }] },
    },
    // All storefront GraphQL operations must go through codegen (packages/storefront/codegen.ts)
    // — a hand-written query/mutation string is invisible to the schema and can't be typed.
    // See AGENTS.md's storefront rule and docs/frontend.md.
    {
        files: ['packages/storefront/src/**/*.ts'],
        ignores: ['packages/storefront/src/api/generated/**', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: { local: { rules: { 'no-raw-graphql': noRawGraphql } } },
        rules: {
            'local/no-raw-graphql': 'error',
        },
    },
    // REST controllers and EventBus listeners — the actual entry points for external, unreliable
    // event sources (a webhook, an ERP/the ERP callback, a branch→central sync consumer) — must never
    // call a risky payment-processing method directly. See AGENTS.md sync rule #12 and
    // eslint-rules/no-sync-payment-processing.js's own header comment for the full rationale.
    // GraphQL *resolvers* are deliberately NOT in scope here: a mutation like `payProformaInvoice` invoked
    // synchronously by an authenticated client (a "pay now" button waiting for a real-time
    // result) is a normal request/response command, not the "external system fired an event and
    // moved on" scenario rule #12 is about — an early version of this rule scoped resolvers too
    // and immediately false-positived on exactly that legitimate mutation.
    // `apps/server/src/payment-method-handlers.ts` is the one known, accepted exception: its
    // `onlineStubPaymentHandler` is a synchronous checkout-time stub (no real acquirer webhook
    // exists yet), called out explicitly in AGENTS.md as a demo stub to replace once real
    // acquiring is wired up — excluded here rather than silently passing, so the exception stays
    // visible.
    {
        files: ['packages/plugins/**/*.controller.ts', 'packages/plugins/**/*.listener.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: { local: { rules: { 'no-sync-payment-processing': noSyncPaymentProcessing } } },
        rules: {
            'local/no-sync-payment-processing': 'error',
        },
    },
    outboundConfig,
    // mivend.issue.84.88 (2026-09-15): stock.handler.ts read `payload.availableQuantity != null`
    // and treated an absent key as "no data" instead of "explicit 0" — Integration Service's
    // contract declares available_quantity as a plain (non-optional) proto3 double, whose
    // zero-value is OMITTED from the decoded JSON entirely, same shape as issue #89's
    // isActive/isDeleted bug. Scoped to handlers/** (the only files that read a raw decoded
    // Kafka payload directly) — see eslint-rules/no-null-check-on-plain-proto-scalar.js and the
    // external-integration-rules skill for the full explanation and the field denylist.
    {
        files: ['packages/plugins/erp-integration/src/handlers/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: {
            local: {
                rules: { 'no-null-check-on-plain-proto-scalar': noNullCheckOnPlainProtoScalar },
            },
        },
        rules: {
            'local/no-null-check-on-plain-proto-scalar': 'error',
        },
    },
    // Concurrency conventions (docs/concurrency.md): warnings, not errors — a nudge over a
    // pre-existing backlog. Escape hatch for the first rule: `// best-effort: <reason>`.
    {
        files: ['packages/plugins/**/src/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**'],
        languageOptions: { parser: tsParser },
        plugins: {
            concurrency: { rules: { 'no-swallowed-handler-error': noSwallowedHandlerError } },
        },
        rules: { 'concurrency/no-swallowed-handler-error': 'warn' },
    },
    {
        files: ['packages/**/*.ts', 'apps/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**', 'packages/shared/src/aggregate-lock.ts'],
        languageOptions: { parser: tsParser },
        plugins: { locks: { rules: { 'no-raw-advisory-lock': noRawAdvisoryLock } } },
        rules: { 'locks/no-raw-advisory-lock': 'warn' },
    },
    {
        files: ['packages/plugins/**/*.ts', 'apps/server/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**', '**/migrations/**', '**/migration*.ts'],
        languageOptions: { parser: tsParser },
        plugins: { db: { rules: { 'no-raw-connection': noRawConnection } } },
        rules: { 'db/no-raw-connection': 'error' },
    },
    {
        files: ['packages/plugins/**/*.ts', 'apps/server/**/*.ts', 'packages/shared/**/*.ts'],
        ignores: [
            '**/*.test.ts',
            '**/__tests__/**',
            '**/migrations/**',
            // The core, the entity and its registration, and the sync handler that writes the rows.
            'packages/plugins/access-control/src/hierarchy/**',
            'packages/plugins/access-control/src/entities/employee-manager.entity.ts',
            'packages/plugins/access-control/src/access-control.plugin.ts',
            'packages/plugins/erp-integration/src/handlers/employee-manager.handler.ts',
        ],
        languageOptions: { parser: tsParser },
        plugins: { hierarchy: { rules: { 'no-own-hierarchy-walk': noOwnHierarchyWalk } } },
        rules: { 'hierarchy/no-own-hierarchy-walk': 'error' },
    },
    {
        files: ['packages/plugins/*/src/**/*.ts', 'apps/server/src/**/*.ts'],
        ignores: ['**/*.test.ts', '**/__tests__/**', '**/migrations/**'],
        languageOptions: { parser: tsParser },
        plugins: { pagination: { rules: { 'no-unguarded-page-count': noUnguardedPageCount } } },
        rules: { 'pagination/no-unguarded-page-count': 'error' },
    },
    {
        files: [
            'packages/plugins/*/src/**/*.ts',
            'packages/shared/src/**/*.ts',
            'apps/server/src/**/*.ts',
        ],
        ignores: [
            '**/*.test.ts',
            '**/__tests__/**',
            '**/migrations/**',
            '**/migration*.ts',
            '**/seed*',
            '**/dev-seed*/**',
            '**/scripts/**',
        ],
        languageOptions: { parser: tsParser },
        plugins: { bounded: { rules: { 'no-unbounded-query': noUnboundedQuery } } },
        rules: { 'bounded/no-unbounded-query': 'error' },
    },
    // #216: storefront .vue files are parsed only for the i18n guard.
    {
        files: ['packages/storefront/src/**/*.vue'],
        languageOptions: {
            parser: vueParser,
            parserOptions: { parser: tsParser, sourceType: 'module' },
        },
        plugins: { '@intlify/vue-i18n': vueI18n },
        rules: {
            ...Object.fromEntries(Object.keys(js.configs.recommended.rules).map(r => [r, 'off'])),
            '@intlify/vue-i18n/no-raw-text': ['error', { ignorePattern: '^[^A-Za-zА-Яа-яЁё]+$' }],
        },
    },
    prettierConfig, // must be last — disables rules that conflict with prettier
    {
        ignores: [
            '**/dist/**',
            '**/node_modules/**',
            '**/storybook-static/**',
            'infrastructure/scripts/**',
            // Agent worktrees are full checkouts of other branches, linted in their own runs.
            '.claude/worktrees/**',
            // Codegen output (packages/storefront/codegen.ts) — never hand-edited, regenerated
            // from the schema + .graphql operation files.
            'packages/storefront/src/api/generated/**',
            // Codegen output (packages/manager/codegen.ts, issue #86) — same reasoning as
            // storefront's above.
            'packages/manager/src/api/generated/**',
            // Codegen output (@vendure/dashboard's gql-tada introspection, gqlOutputPath in
            // packages/dashboard/vite.config.ts) — never hand-edited, regenerated on dev/build.
            'packages/dashboard/gql/**',
            // Plain Node CLI scripts (not app source, no `.ts`/tsconfig coverage) — same reasoning
            // as infrastructure/scripts/** above: only `**/*.ts` gets the `no-undef: 'off'`
            // override, so a bare `.mjs` Node script otherwise fails lint on ordinary `process`/
            // `console` globals since no Node environment is configured for plain JS files here.
            'packages/e2e/manual-driver.mjs',
            'packages/e2e/check-page.mjs',
            'packages/plugins/erp-integration/seed-warehouses-via-inbox.mjs',
        ],
    },
];
