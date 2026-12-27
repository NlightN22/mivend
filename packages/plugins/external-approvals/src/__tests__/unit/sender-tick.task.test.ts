import { describe, expect, it, vi } from 'vitest';

import { ApprovalDueProbeService } from '../../sender-tick/approval-due-probe.service';
import { SENDER_GROUPS } from '../../sender-tick/sender-runners';
import { createSenderTickTask } from '../../sender-tick/sender-tick.task';

type Execute = (args: { injector: { get: (token: unknown) => unknown } }) => Promise<unknown>;

function harness(
    due: boolean,
    failing: unknown[] = [],
): { run: () => Promise<unknown>; processed: unknown[] } {
    const processed: unknown[] = [];
    const processors = new Map<unknown, { processDue: () => Promise<object> }>();
    for (const group of SENDER_GROUPS) {
        for (const sender of group.senders) {
            processors.set(sender, {
                processDue: vi.fn(async () => {
                    processed.push(sender);
                    if (failing.includes(sender)) throw new Error('boom');
                    return {};
                }),
            });
        }
    }
    const probe = { hasDue: vi.fn(async () => due) };
    const injector = {
        get: (token: unknown) =>
            token === ApprovalDueProbeService ? probe : processors.get(token),
    };
    const task = createSenderTickTask({ instanceType: 'central' } as never);
    const execute = (task as unknown as { options: { execute: Execute } }).options.execute;
    return { run: () => execute({ injector }), processed };
}

describe('the merged sender tick', () => {
    it('does nothing when the probe finds no due row', async () => {
        const h = harness(false);
        expect(await h.run()).toEqual({ idle: true });
        expect(h.processed).toEqual([]);
    });

    it('runs every sender once when something is due', async () => {
        const h = harness(true);
        await h.run();
        const all = SENDER_GROUPS.flatMap(group => group.senders);
        expect(h.processed.slice().sort()).toEqual(all.slice().sort());
    });

    it('lets the other groups run when one fails, then reports the failure', async () => {
        const failing = SENDER_GROUPS[0]!.senders[0]!;
        const h = harness(true, [failing]);
        await expect(h.run()).rejects.toThrow(/approval: Error: boom/);
        expect(h.processed).toContain(SENDER_GROUPS[3]!.senders[0]);
    });

    it('stays off on a branch instance', async () => {
        const task = createSenderTickTask({ instanceType: 'branch' } as never);
        const execute = (task as unknown as { options: { execute: Execute } }).options.execute;
        expect(await execute({ injector: { get: () => undefined } })).toEqual({ skipped: true });
    });
});
