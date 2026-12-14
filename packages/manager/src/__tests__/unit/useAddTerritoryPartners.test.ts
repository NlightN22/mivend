import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const adminApi = vi.fn();
vi.mock('../../api/client', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/client')>()),
    adminApi: (...args: unknown[]) => adminApi(...args),
}));

import { useAddTerritoryPartners } from '../../composables/useAddTerritoryPartners';

const page = (names: string[]): object => ({
    partners: {
        totalItems: names.length,
        items: names.map((name, i) => ({
            id: String(i + 1),
            name,
            number: String(100 + i),
            counterpartyCount: 2,
        })),
    },
});

async function settle(): Promise<void> {
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
}

describe('useAddTerritoryPartners', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        adminApi.mockReset();
    });
    afterEach(() => vi.useRealTimers());

    it('asks for nothing until there is a search term', async () => {
        const form = useAddTerritoryPartners(ref('1'));
        await settle();
        expect(adminApi).not.toHaveBeenCalled();
        form.term.value = '  ';
        await settle();
        expect(adminApi).not.toHaveBeenCalled();
        expect(form.results.value).toEqual([]);
    });

    it('searches active partners by name, number or tax number', async () => {
        adminApi.mockResolvedValue(page(['Alpha', 'Beta']));
        const form = useAddTerritoryPartners(ref('1'));
        form.term.value = 'alp';
        await settle();
        expect(adminApi.mock.calls[0][1].options).toEqual({
            take: 20,
            filter: {
                _and: [
                    { status: { eq: 'active' } },
                    {
                        _or: [
                            { name: { contains: 'alp' } },
                            { number: { contains: 'alp' } },
                            { inn: { contains: 'alp' } },
                        ],
                    },
                ],
            },
        });
        expect(form.results.value.map(p => p.name)).toEqual(['Alpha', 'Beta']);
    });

    it('clearing the term clears the list', async () => {
        adminApi.mockResolvedValue(page(['Alpha']));
        const form = useAddTerritoryPartners(ref('1'));
        form.term.value = 'a';
        await settle();
        form.term.value = '';
        await settle();
        expect(form.results.value).toEqual([]);
    });

    it('sends the picked partner ids and toggles a pick off', async () => {
        adminApi.mockResolvedValueOnce(page(['Alpha', 'Beta']));
        const form = useAddTerritoryPartners(ref('9'));
        form.term.value = 'a';
        await settle();
        form.results.value.forEach(partner => form.toggle(partner));
        form.toggle(form.results.value[1]);
        expect([...form.picked.value.keys()]).toEqual(['1']);
        adminApi.mockResolvedValueOnce({ addTerritoryPartners: [] });
        expect(await form.submit()).toBe(true);
        expect(adminApi.mock.calls.at(-1)?.[1]).toEqual({ territoryId: '9', partnerIds: ['1'] });
    });

    it('keeps the dialog open and shows the refusal when the server refuses', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        adminApi.mockRejectedValueOnce(new Error('boom'));
        const form = useAddTerritoryPartners(ref('9'));
        form.picked.value = new Map([['1', 'Alpha']]);
        expect(await form.submit()).toBe(false);
        expect(form.saveFailed.value).toBe(true);
    });
});
