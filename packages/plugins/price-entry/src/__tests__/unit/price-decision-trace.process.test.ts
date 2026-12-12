import { describe, expect, it, vi } from 'vitest';
import type { Injector, Order, RequestContext } from '@vendure/core';

import { priceDecisionTraceProcess } from '../../price-decision-trace.process';

const ctx = {} as RequestContext;
const order = { id: 7 } as unknown as Order;
const capture = vi.fn(async (): Promise<void> => undefined);

priceDecisionTraceProcess.init?.({ get: () => ({ capture }) } as unknown as Injector);
const end = (from: string, to: string): Promise<unknown> =>
    Promise.resolve(
        priceDecisionTraceProcess.onTransitionEnd?.(from as never, to as never, { ctx, order }),
    );

describe('priceDecisionTraceProcess', () => {
    it.each([
        ['AddingItems', 'ArrangingPayment', 1],
        ['Draft', 'ArrangingPayment', 1],
        ['ArrangingPayment', 'AddingItems', 0],
        ['ArrangingPayment', 'PaymentAuthorized', 0],
        ['AddingItems', 'Cancelled', 0],
    ])('%s to %s captures %i time(s)', async (from, to, times) => {
        capture.mockClear();
        await end(from, to);
        expect(capture).toHaveBeenCalledTimes(times);
    });

    it('lets a failing capture reach the state machine, which stops the transition', async () => {
        capture.mockRejectedValueOnce(new Error('trace write failed'));
        await expect(end('AddingItems', 'ArrangingPayment')).rejects.toThrow('trace write failed');
    });
});
