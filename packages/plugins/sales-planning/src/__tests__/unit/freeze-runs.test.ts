import { describe, expect, it } from 'vitest';

import type { SalesSliceSetMember } from '../../entities/sales-slice-set-member.entity';
import { runsOf } from '../../sales-plan-kpi-freeze.service';

const member = (
    subjectId: string,
    validFrom: string,
    validTo: string | null,
): SalesSliceSetMember => ({ subjectId, validFrom, validTo }) as SalesSliceSetMember;

describe('runsOf', () => {
    it('stores each set once, in runs of months with the same members', () => {
        const months = ['2026-12', '2027-01', '2027-02', '2027-03'];
        const runs = runsOf(
            [
                member('a', '2026-12-01', null),
                member('b', '2027-01-01', '2027-01-31'),
                member('c', '2027-03-01', '2027-03-31'),
            ],
            months,
        );
        expect(runs).toEqual([
            { from: '2026-12', to: '2026-12', members: ['a'] },
            { from: '2027-01', to: '2027-01', members: ['a', 'b'] },
            { from: '2027-02', to: '2027-02', members: ['a'] },
            { from: '2027-03', to: '2027-03', members: ['a', 'c'] },
        ]);
    });

    it('keeps a year of unchanged members as one run, so the snapshot does not grow with the months', () => {
        const months = Array.from(
            { length: 12 },
            (_, i) => `2026-${String(i + 1).padStart(2, '0')}`,
        );
        const runs = runsOf(
            [member('a', '2020-01-01', null), member('b', '2020-01-01', null)],
            months,
        );
        expect(runs).toEqual([{ from: '2026-01', to: '2026-12', members: ['a', 'b'] }]);
    });

    it('gives an empty run for a month nobody is in', () => {
        expect(runsOf([], ['2026-12'])).toEqual([{ from: '2026-12', to: '2026-12', members: [] }]);
    });
});
