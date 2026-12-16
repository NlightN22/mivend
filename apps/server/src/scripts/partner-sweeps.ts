import {
    bootstrapWorker,
    RequestContextService,
    UserService,
    VendurePlugin,
    type RequestContext,
    type VendureConfig,
    type SchedulerStrategy,
} from '@vendure/core';
import {
    PartnerSweepsRunService,
    heldSummary,
    sweepExitCode,
    type SweepsReport,
} from '@mivend/plugin-partners';

import { withBootstrapLock } from '../bootstrap-lock';
import { parseArgs, USAGE } from './partner-sweeps-args';
import { isolateFromBrokers } from './partner-sweeps-env';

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

// Logs go to stderr; stdout carries exactly one JSON report.
function quietLogger(): void {
    console.log = (...args: unknown[]): void => console.error(...args);
}

async function systemContext(
    config: VendureConfig,
    app: Awaited<ReturnType<typeof bootstrapWorker>>['app'],
): Promise<RequestContext> {
    const anon = await app.get(RequestContextService).create({ apiType: 'admin' });
    const identifier = config.authOptions.superadminCredentials?.identifier;
    const user = identifier
        ? await app.get(UserService).getUserByEmailAddress(anon, identifier, 'administrator')
        : undefined;
    if (!user) throw new Error('The superadmin account was not found');
    return app.get(RequestContextService).create({ apiType: 'admin', user });
}

async function main(): Promise<number> {
    let args;
    try {
        args = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(String(error instanceof Error ? error.message : error));
        console.error(USAGE);
        return 2;
    }
    quietLogger();
    isolateFromBrokers(process.env);
    const { config } = await import('../vendure-config');
    const worker = await withBootstrapLock(() =>
        bootstrapWorker({
            ...config,
            plugins: [...(config.plugins ?? []), IdleSchedulerPlugin],
            jobQueueOptions: { ...(config.jobQueueOptions ?? {}), activeQueues: ['send-email'] },
        }),
    );
    let report: SweepsReport | undefined;
    try {
        const ctx = await systemContext(config, worker.app);
        report = await worker.app.get(PartnerSweepsRunService, { strict: false }).run(ctx, {
            live: args.live,
            only: args.only,
            limits: { maxLinks: args.maxLinks, maxPartners: args.maxPartners },
        });
        process.stdout.write(`${JSON.stringify(report)}\n`);
        if (report.held.length > 0) console.error(heldSummary(report.held));
        return sweepExitCode(report);
    } finally {
        await worker.app.close();
    }
}

main()
    .then(code => process.exit(code))
    .catch(error => {
        console.error(error);
        const message = String(error instanceof Error ? error.message : error);
        process.stdout.write(`${JSON.stringify({ errors: [message], stopped: false })}\n`);
        process.exit(1);
    });
