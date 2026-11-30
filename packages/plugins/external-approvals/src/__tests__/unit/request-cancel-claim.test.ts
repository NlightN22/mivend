import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers: unknown[][] = [];
const warn = vi.fn();

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => answers.shift() ?? [],
}));
vi.mock('@nestjs/common', async importOriginal => ({
    ...(await importOriginal<object>()),
    Logger: { warn: (...args: unknown[]) => warn(...args) },
}));

import { SqlRequestCancelStore } from '../../request-cancel.store';

const connection = {
    withTransaction: async (ctx: unknown, work: (c: unknown) => unknown) => work(ctx),
};
const store = new SqlRequestCancelStore(connection as never);

describe('cancel claim local end warning', () => {
    beforeEach(() => {
        answers.length = 0;
        warn.mockClear();
    });

    it('does not warn when no row ended locally', async () => {
        answers.push([], []);
        await store.claimDue({} as never, new Date(), 10, 1000);
        expect(warn).not.toHaveBeenCalled();
    });

    it('warns once with the count when rows ended locally', async () => {
        answers.push([{ id: 1 }], []);
        await store.claimDue({} as never, new Date(), 10, 1000);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0][0])).toContain('Ended 1 cancelled');
    });
});
