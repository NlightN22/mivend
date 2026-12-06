import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FADING_VIEWS, fetchFadingCustomers } from '../../api/fadingCustomers';
import { adminApi } from '../../api/client';

vi.mock('../../api/client', () => ({ adminApi: vi.fn() }));

const query = {
    search: '  north ',
    conditions: [],
    columns: [],
    sort: { field: 'gapsSinceLast', dir: 'DESC' as const },
    take: 25,
    skip: 50,
};

const answer = (over = {}): unknown => ({
    fadingCustomers: {
        outcome: 'OK',
        totalItems: 7,
        scopeCustomers: 40,
        stateCounts: [
            { state: 'FADING', customers: 3 },
            { state: 'LOST', customers: 4 },
        ],
        items: [],
        ...over,
    },
});

const sent = (): Record<string, unknown> =>
    (vi.mocked(adminApi).mock.calls.at(-1)?.[1] as { options: Record<string, unknown> }).options;

beforeEach(() => vi.mocked(adminApi).mockReset());

describe('fetchFadingCustomers', () => {
    it('asks the server for the chosen state, the page and the trimmed search, nothing computed here', async () => {
        vi.mocked(adminApi).mockResolvedValue(answer());
        const page = await fetchFadingCustomers(query, 'LOST');
        expect(sent()).toMatchObject({ states: ['LOST'], take: 25, skip: 50, search: 'north' });
        expect(page).toMatchObject({ totalItems: 7, outcome: 'OK', scopeCustomers: 40 });
        expect(page.counts).toEqual({ ACTIVE: 0, FADING: 3, LOST: 4, NEW: 0 });
    });

    it('sends no state for the all chip', async () => {
        vi.mocked(adminApi).mockResolvedValue(answer());
        await fetchFadingCustomers(query, 'all');
        expect(sent().states).toBeUndefined();
        expect(FADING_VIEWS[0]).toBe('all');
    });

    it('sends the two sorts the service has both ways and falls back to the default for any other', async () => {
        vi.mocked(adminApi).mockResolvedValue(answer());
        await fetchFadingCustomers({ ...query, sort: { field: 'daysSince', dir: 'ASC' } }, 'all');
        expect(sent().sort).toEqual({ field: 'daysSince', dir: 'ASC' });
        await fetchFadingCustomers(
            { ...query, sort: { field: 'gapsSinceLast', dir: 'ASC' } },
            'all',
        );
        expect(sent().sort).toEqual({ field: 'gapsSinceLast', dir: 'DESC' });
        await fetchFadingCustomers({ ...query, sort: { field: 'amount', dir: 'ASC' } }, 'all');
        expect(sent().sort).toEqual({ field: 'gapsSinceLast', dir: 'DESC' });
    });

    it('carries a reason instead of rows when the server could not build the list', async () => {
        vi.mocked(adminApi).mockResolvedValue(
            answer({ outcome: 'UNAVAILABLE', stateCounts: [], totalItems: 0 }),
        );
        const page = await fetchFadingCustomers(query, 'all');
        expect(page).toMatchObject({ outcome: 'UNAVAILABLE', items: [], totalItems: 0 });
    });
});
