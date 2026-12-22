import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Injector, RequestContext } from '@vendure/core';
import { EntityHydrator, TransactionalConnection, TranslatorService } from '@vendure/core';

import { PackagingPolicyService } from '../../packaging-policy.service';
import { multiplicityOrderProcess, packChangedMessage } from '../../multiplicity-order.process';

const ctx = { apiType: 'shop' } as RequestContext;
let lines: Array<Record<string, unknown>>;
let steps: Map<string, number>;
const requiredMultiples = vi.fn();

const line = (variantId: number, quantity: number): Record<string, unknown> => ({
    quantity,
    productVariantId: variantId,
    productVariant: { id: variantId },
});

beforeEach(() => {
    lines = [];
    steps = new Map();
    requiredMultiples.mockReset().mockImplementation(async () => steps);
    multiplicityOrderProcess.init!({
        get: (token: unknown) => {
            if (token === TransactionalConnection)
                return { getRepository: () => ({ find: async () => lines }) };
            if (token === PackagingPolicyService) return { requiredMultiples };
            if (token === EntityHydrator) return { hydrate: async () => undefined };
            if (token === TranslatorService) return { translate: () => ({ name: 'Widget' }) };
            return undefined;
        },
    } as unknown as Injector);
});

const run = (from: string, to: string, context: RequestContext = ctx): Promise<unknown> =>
    multiplicityOrderProcess.onTransitionStart!(
        from as never,
        to as never,
        {
            ctx: context,
            order: { id: 1, customerId: 7, customFields: { branchId: 'branch-a' } },
        } as never,
    ) as Promise<unknown>;

describe('multiplicityOrderProcess (pack changed after the line was added)', () => {
    it('refuses placement when a quantity is no longer a multiple of the pack, naming the step', async () => {
        lines = [line(10, 4), line(11, 6)];
        steps = new Map([
            ['10', 20],
            ['11', 3],
        ]);
        expect(await run('AddingItems', 'ArrangingPayment')).toBe(packChangedMessage('Widget', 20));
        expect(requiredMultiples).toHaveBeenCalledWith(ctx, expect.any(Array), 7, 'branch-a');
    });

    it('lets a valid cart through, including a line whose pack is 1', async () => {
        lines = [line(10, 40), line(11, 5)];
        steps = new Map([['10', 20]]);
        expect(await run('AddingItems', 'ArrangingPayment')).toBeUndefined();
    });

    it('checks again on the move to payment and ignores other transitions', async () => {
        lines = [line(10, 4)];
        steps = new Map([['10', 20]]);
        expect(await run('ArrangingPayment', 'PaymentAuthorized')).toBe(
            packChangedMessage('Widget', 20),
        );
        expect(await run('PaymentAuthorized', 'Shipped')).toBeUndefined();
        expect(await run('ArrangingPayment', 'AddingItems')).toBeUndefined();
    });

    it('refuses an immediate settlement the same way', async () => {
        lines = [line(10, 4)];
        steps = new Map([['10', 20]]);
        expect(await run('ArrangingPayment', 'PaymentSettled')).toBe(
            packChangedMessage('Widget', 20),
        );
    });

    it('lets an admin or internal context through, so a sync replay of a paid order is never refused', async () => {
        lines = [line(10, 4)];
        steps = new Map([['10', 20]]);
        for (const apiType of ['admin', 'custom'] as const) {
            const internal = { apiType } as unknown as RequestContext;
            expect(await run('AddingItems', 'ArrangingPayment', internal)).toBeUndefined();
            expect(await run('ArrangingPayment', 'PaymentAuthorized', internal)).toBeUndefined();
        }
        expect(requiredMultiples).not.toHaveBeenCalled();
    });

    it('does nothing for an empty order', async () => {
        expect(await run('AddingItems', 'ArrangingPayment')).toBeUndefined();
        expect(requiredMultiples).not.toHaveBeenCalled();
    });
});
