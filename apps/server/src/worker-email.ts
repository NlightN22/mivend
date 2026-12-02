import { bootstrapWorker } from '@vendure/core';
import { config } from './vendure-config';
import { assertDatabaseLocale } from './db-locale-check';
import { installDevExtensions } from './dev-extensions';
import { carryOverOrderLineIdentity } from './order-line-identity-carryover';
import { withBootstrapLock } from './bootstrap-lock';

// Isolated so stuck jobs in other queues can't starve password-reset emails — see the
// vendure-workers skill.
assertDatabaseLocale()
    .then(installDevExtensions)
    .then(carryOverOrderLineIdentity)
    .then(() =>
        withBootstrapLock(() =>
            bootstrapWorker({
                ...config,
                jobQueueOptions: {
                    ...(config.jobQueueOptions ?? {}),
                    activeQueues: ['send-email'],
                },
            }),
        ),
    )
    .then(worker => worker.startJobQueue())
    .catch(err => {
        console.error(err);
        process.exit(1);
    });
