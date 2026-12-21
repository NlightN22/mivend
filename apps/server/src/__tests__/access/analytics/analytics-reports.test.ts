import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import type { ActorKey } from '../seed/fixture-plan';

const CATALOG = `query { analyticsReports { key title status note } }`;

async function reports(
    actor: ActorKey | 'superadmin',
): Promise<Array<{ key: string; status: string }>> {
    const result = await admin<{ analyticsReports: Array<{ key: string; status: string }> }>(
        await staffToken(actor),
        CATALOG,
    );
    expect(result.errors ?? []).toEqual([]);
    return result.data!.analyticsReports;
}

describe('analyticsReports access', () => {
    it.each<ActorKey | 'superadmin'>([
        'manager-a',
        'manager-b',
        'head-a',
        'head-b',
        'director',
        'superadmin',
    ])('%s sees the catalog', async actor => {
        const list = await reports(actor);
        expect(list.length).toBeGreaterThan(0);
        expect(list.filter(r => r.status === 'available').map(r => r.key)).toEqual([
            'fading-customers',
            'orders',
            'sales',
            'discounts-bonuses',
        ]);
        expect(list.filter(r => r.status === 'in_development').map(r => r.key)).toEqual([
            'overdue-receivables-month-end',
        ]);
        expect(
            list
                .filter(r => !['available', 'in_development'].includes(r.status))
                .every(r => r.status === 'planned'),
        ).toBe(true);
    });

    it.each<ActorKey>(['operator-a'])('%s sees an empty catalog', async actor => {
        expect(await reports(actor)).toEqual([]);
    });
});
