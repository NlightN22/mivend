import { beforeEach, describe, expect, it, vi } from 'vitest';

const adminApi = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ adminApi }));

import { fetchCounterpartyParties, toPartnerRef } from '../../api/counterpartyParties';
import { partnerNameLinks } from '../../utils/partnerNames';

const found = (items: unknown[]) => ({ counterparties: { items } });

beforeEach(() => adminApi.mockReset());

describe('fetchCounterpartyParties', () => {
    it('asks once for the distinct keys and keys the result the way it was asked', async () => {
        adminApi.mockResolvedValue(
            found([
                { id: '1', erpId: 'e-1', shortName: 'a', currentPartner: { id: '7', name: 'P' } },
                { id: '2', erpId: 'e-2', shortName: 'b', currentPartner: { id: null, name: null } },
            ]),
        );
        const result = await fetchCounterpartyParties(['e-1', 'e-2', 'e-1', ''], 'erpIds');
        expect(adminApi).toHaveBeenCalledTimes(1);
        expect(adminApi.mock.calls[0][1]).toEqual({
            options: { erpIds: ['e-1', 'e-2'], take: 2 },
        });
        expect(result.get('e-1')).toEqual({ name: 'a', partner: { id: '7', name: 'P' } });
        expect(result.get('e-2')).toEqual({ name: 'b', partner: null });
    });

    it('splits more keys than the server takes into bounded requests', async () => {
        adminApi.mockResolvedValue(found([]));
        await fetchCounterpartyParties(Array.from({ length: 201 }, (_, i) => String(i + 1)));
        expect(adminApi.mock.calls.map(c => c[1].options.take)).toEqual([200, 1]);
    });

    it('asks nothing for no keys', async () => {
        expect((await fetchCounterpartyParties([])).size).toBe(0);
        expect(adminApi).not.toHaveBeenCalled();
    });
});

describe('partner links', () => {
    const partners = new Map([
        ['1', { id: '7', name: 'B' }],
        ['2', { id: '8', name: 'A' }],
        ['3', { id: '7', name: 'B' }],
    ]);

    it('gives no reference for a partner the server masked', () => {
        expect(toPartnerRef({ id: null, name: null })).toBeNull();
        expect(toPartnerRef(null)).toBeNull();
    });

    it('links a joined label only when every name in it is resolved', () => {
        expect(partnerNameLinks(['1', '2', '3'], partners, 'A, B')?.map(p => p.id)).toEqual([
            '8',
            '7',
        ]);
        expect(partnerNameLinks(['1'], partners, 'A, B')).toBeNull();
        expect(partnerNameLinks(['9'], partners, '—')).toBeNull();
    });
});
