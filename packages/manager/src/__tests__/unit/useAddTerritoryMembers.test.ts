import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const adminApi = vi.fn();
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: (...args: unknown[]) => adminApi(...args),
}));

import { useAddTerritoryMembers } from '../../composables/useAddTerritoryMembers';

const page = (names: string[]): object => ({
    counterparties: {
        totalItems: names.length,
        items: names.map((shortName, i) => ({ id: String(i + 1), shortName, tradingPoints: [] })),
    },
});

async function settle(): Promise<void> {
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
}

describe('useAddTerritoryMembers', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        adminApi.mockReset();
    });
    afterEach(() => vi.useRealTimers());

    it('asks for nothing until there is a name, a manager condition or the team switch', async () => {
        const form = useAddTerritoryMembers(ref('1'));
        await settle();
        expect(adminApi).not.toHaveBeenCalled();
        expect(form.hasCriteria.value).toBe(false);
    });

    it('lists the caller team through the myTeam option without a search term', async () => {
        adminApi.mockResolvedValue(page(['Alpha', 'Beta']));
        const form = useAddTerritoryMembers(ref('1'));
        form.fill.myTeam.value = true;
        await settle();
        expect(adminApi.mock.calls[0][1]).toMatchObject({
            options: { status: 'active', myTeam: true, take: 20 },
        });
        expect(form.results.value.map(c => c.shortName)).toEqual(['Alpha', 'Beta']);
    });

    it('sends the manager conditions as the standard filter and keeps the term for add-all', async () => {
        adminApi.mockResolvedValue(page(['Alpha']));
        const form = useAddTerritoryMembers(ref('1'));
        form.fill.conditions.value = [
            { columnKey: 'manager', operator: 'in', value: ['m-1', 'm-2'] },
        ] as never;
        form.term.value = 'alp';
        await settle();
        const options = adminApi.mock.calls[0][1].options;
        expect(options.search).toBe('alp');
        expect(options.filter).toHaveProperty('managerErpId');
        expect(form.fill.search.value).toBe('alp');
    });

    it('a changed criterion drops a previous add-all preview', async () => {
        adminApi.mockResolvedValue(page([]));
        const form = useAddTerritoryMembers(ref('1'));
        form.fill.preview.value = { addableCount: 3 } as never;
        form.fill.myTeam.value = true;
        await settle();
        expect(form.fill.preview.value).toBeNull();
    });

    it('adds the partners of the picked customers once each and ignores a customer with no partner', async () => {
        adminApi.mockResolvedValueOnce({
            counterparties: {
                totalItems: 3,
                items: [
                    { id: '1', shortName: 'A', tradingPoints: [], currentPartner: { id: '7' } },
                    { id: '2', shortName: 'B', tradingPoints: [], currentPartner: { id: '7' } },
                    { id: '3', shortName: 'C', tradingPoints: [], currentPartner: null },
                ],
            },
        });
        const form = useAddTerritoryMembers(ref('1'));
        form.fill.myTeam.value = true;
        await settle();
        form.results.value.forEach(customer => form.toggle(customer));
        expect([...form.picked.value.keys()]).toEqual(['1', '2']);
        adminApi.mockResolvedValueOnce({ addTerritoryPartners: [] });
        expect(await form.submit()).toBe(true);
        expect(adminApi.mock.calls.at(-1)?.[1]).toEqual({ territoryId: '1', partnerIds: ['7'] });
    });
});
