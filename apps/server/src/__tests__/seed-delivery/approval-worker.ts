import { Client } from 'pg';
import { VendurePlugin, bootstrapWorker, type SchedulerStrategy } from '@vendure/core';
import type { ApprovalResultService } from '@mivend/plugin-external-approvals';

import { localContourEnv, serverEnv } from '../e2e-stack/stack-env';
import { testDbConnection } from '../access/harness/test-database';

const idle: SchedulerStrategy = {
    executeTask: () => () => undefined,
    getTasks: async () => [],
    getTask: async () => undefined,
    triggerTask: async () => undefined,
    updateTask: async () => {
        throw new Error('This process runs no scheduled tasks');
    },
};

@VendurePlugin({
    configuration: c => {
        c.schedulerOptions.schedulerStrategy = idle;
        return c;
    },
})
class IdleSchedulerPlugin {}

// A worker with the server's modules on the stack database and no scheduled tasks, so it never sends a request itself.
export async function withApprovalWorker(
    database: string,
    run: (service: ApprovalResultService, client: Client) => Promise<void>,
): Promise<void> {
    const base = localContourEnv();
    Object.assign(
        process.env,
        serverEnv(base, database, process.env.RABBITMQ_URL ?? base.RABBITMQ_URL ?? ''),
    );
    const { config } = await import('../../vendure-config');
    const { ApprovalResultService: Service } = await import('@mivend/plugin-external-approvals');
    const client = new Client({ ...testDbConnection(), database });
    await client.connect();
    const worker = await bootstrapWorker({
        ...config,
        plugins: [...(config.plugins ?? []), IdleSchedulerPlugin],
    });
    try {
        await run(worker.app.get(Service, { strict: false }), client);
    } finally {
        await client.end();
        await worker.app.close();
    }
}
