import {
    bootstrapWorker,
    RequestContextService,
    UserService,
    VendurePlugin,
    type RequestContext,
    type VendureConfig,
    type SchedulerStrategy,
} from '@vendure/core';
import { PaymentCycleClient, medianCycleByCounterparty } from '@mivend/plugin-analytics';
import { InitialLimitsApplyService, InitialLimitsPlanService } from '@mivend/plugin-partners';

import { withBootstrapLock } from '../bootstrap-lock';
import { parseArgs, USAGE } from './initial-limits-args';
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
    try {
        const ctx = await systemContext(config, worker.app);
        const cycles = worker.app.get(PaymentCycleClient, { strict: false });
        const paymentCycles = args.placeholderTerm
            ? undefined
            : async (ids: string[]): Promise<Map<string, number>> =>
                  medianCycleByCounterparty(await cycles.getPaymentCycle(ids));
        const plan = await worker.app
            .get(InitialLimitsPlanService, { strict: false })
            .plan(ctx, { partnerIds: args.partnerIds, paymentCycles });
        const json = (value: unknown): string =>
            JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
        if (!args.live) {
            process.stdout.write(`${json({ partners: plan })}\n`);
            return 0;
        }
        const ids = plan
            .filter(p => p.counterparties.some(c => c.apply === 'auto'))
            .map(p => p.partnerId)
            .slice(0, args.maxPartners ?? plan.length);
        const results = await worker.app
            .get(InitialLimitsApplyService, { strict: false })
            .apply(ctx, ids, paymentCycles);
        process.stdout.write(`${json({ applied: results })}\n`);
        return 0;
    } finally {
        await worker.app.close();
    }
}

main()
    .then(code => process.exit(code))
    .catch(error => {
        console.error(error);
        const message = String(error instanceof Error ? error.message : error);
        process.stdout.write(`${JSON.stringify({ errors: [message] })}\n`);
        process.exit(1);
    });
