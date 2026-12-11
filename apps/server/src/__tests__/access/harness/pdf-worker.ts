import { VendurePlugin, bootstrapWorker, type SchedulerStrategy } from '@vendure/core';

import { config } from '../../../vendure-config';

const INBOX_TASKS = new Set([
    'erp-integration-inbox-critical',
    'erp-integration-inbox-user',
    'erp-integration-inbox-bulk',
    'erp-integration-inbox-contacts',
    'erp-integration-inbox-sales-documents',
    'erp-integration-inbox-properties',
]);

// Other scheduled tasks would change seeded rows under the specs; only the inbox sweep applies synthetic ERP messages.
function inboxOnly(inner: SchedulerStrategy): SchedulerStrategy {
    return {
        init: injector => inner.init?.(injector),
        destroy: () => inner.destroy?.(),
        registerTask: task => inner.registerTask?.(task),
        executeTask: task => (INBOX_TASKS.has(task.id) ? inner.executeTask(task) : () => undefined),
        getTasks: () => inner.getTasks(),
        getTask: id => inner.getTask(id),
        updateTask: input => inner.updateTask(input),
        triggerTask: task => inner.triggerTask(task),
    };
}

@VendurePlugin({
    configuration: c => {
        c.schedulerOptions.schedulerStrategy = inboxOnly(c.schedulerOptions.schedulerStrategy);
        return c;
    },
})
class InboxOnlySchedulerPlugin {}

bootstrapWorker({
    ...config,
    plugins: [...(config.plugins ?? []), InboxOnlySchedulerPlugin],
    jobQueueOptions: {
        ...config.jobQueueOptions,
        activeQueues: ['generate-document', 'apply-collection-filters'],
    },
})
    .then(worker => worker.startJobQueue())
    .catch(err => {
        console.error(err);
        process.exit(1);
    });
