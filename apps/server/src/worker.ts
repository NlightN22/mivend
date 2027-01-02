import { bootstrapWorker } from '@vendure/core';
import { config } from './vendure-config';
import { assertDatabaseLocale } from './db-locale-check';
import { installDevExtensions } from './dev-extensions';
import { carryOverOrderLineIdentity } from './order-line-identity-carryover';
import { withBootstrapLock } from './bootstrap-lock';

// Must not overlap worker-email.ts's `send-email` — see the vendure-workers skill.
const ALL_QUEUES_EXCEPT_EMAIL = [
    'apply-collection-filters', // Vendure core (CollectionService)
    'clean-sessions', // Vendure core (SessionService)
    'update-search-index', // Vendure core (DefaultSearchPlugin), listed so it's never orphaned
    'generate-document', // this project's own (plugin-documents, PdfGeneratorService)
    'product-photo-sync', // this project's own (plugin-erp-integration, ProductPhotoSyncService)
    'contract-file-sync', // this project's own (plugin-erp-integration, ContractFileSyncService)
    'bulk-batch-run', // this project's own (plugin-bulk-operations, BulkRunQueue)
    'contract-scan-verify', // this project's own (plugin-documents, ContractScanVerifyService)
];

// Nest's shutdown hooks close the app but leftover handles can keep the process alive with no
// connections (issue #186); ts-node-dev then leaves a dead worker consuming nothing.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => setTimeout(() => process.exit(0), 10_000).unref());
}

assertDatabaseLocale()
    .then(installDevExtensions)
    .then(carryOverOrderLineIdentity)
    .then(() =>
        withBootstrapLock(() =>
            bootstrapWorker({
                ...config,
                jobQueueOptions: {
                    ...(config.jobQueueOptions ?? {}),
                    activeQueues: ALL_QUEUES_EXCEPT_EMAIL,
                },
            }),
        ),
    )
    .then(worker => worker.startJobQueue())
    .catch(err => {
        console.error(err);
        process.exit(1);
    });
