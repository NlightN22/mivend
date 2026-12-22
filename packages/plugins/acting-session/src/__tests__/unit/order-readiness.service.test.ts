import { describe, expect, it, vi } from 'vitest';

import { OrderReadinessService } from '../../order-readiness.service';

vi.mock('shared', () => ({ ctxQuery: vi.fn(async () => [{}]) }));

const counterparty = {
    id: 'cp-1',
    isActive: true,
    erpId: 'e1',
    inn: '1',
    legalName: 'n',
    legalAddress: 'a',
};
const contract = { organizationId: 'org', priceTypeId: 'pt' };

function setup(over: { found?: unknown; contract?: unknown; scope?: Error } = {}) {
    const connection = {
        getRepository: () => ({
            findOne: async () => ('found' in over ? over.found : counterparty),
        }),
    };
    const scope = {
        assertWritableOrOfOwnedPartner: vi.fn(async () => {
            if (over.scope) throw over.scope;
        }),
    };
    const contracts = {
        resolveOrderContract: vi.fn(async () => ('contract' in over ? over.contract : contract)),
    };
    const partners = { hasPartner: vi.fn(async () => true) };
    return new OrderReadinessService(
        connection as never,
        scope as never,
        contracts as never,
        partners as never,
    );
}

const ctx = {} as never;

describe('OrderReadinessService', () => {
    it('is ready for a complete counterparty', async () => {
        expect(await setup().read(ctx, 'cp-1')).toEqual({ ready: true, items: [] });
    });

    it('is not ready without a usable contract and refuses the start with the same code', async () => {
        const service = setup({ contract: null });
        expect((await service.read(ctx, 'cp-1')).ready).toBe(false);
        await expect(service.assertCanStart(ctx, 'cp-1', null)).rejects.toThrow(
            'ORDER_NOT_READY: no-usable-contract',
        );
    });

    it('does not refuse the start on warnings only', async () => {
        const service = setup({ found: { ...counterparty, inn: null } });
        const result = await service.read(ctx, 'cp-1');
        expect(result.ready).toBe(true);
        await expect(service.assertCanStart(ctx, 'cp-1', null)).resolves.toBeUndefined();
    });

    it('refuses an unknown counterparty and one outside the manager scope', async () => {
        await expect(setup({ found: null }).read(ctx, 'cp-9')).rejects.toThrow(/not found/);
        await expect(setup({ scope: new Error('x') }).read(ctx, 'cp-1')).rejects.toThrow();
    });
});
