import { describe, expect, it } from 'vitest';

import { partHasTotal } from '../../part-total';

const line = (kind: string, subjectId: string, amount: number | string, parent: number | null) => ({
    kind,
    subjectId,
    amount,
    parentLineId: parent,
});

describe('partHasTotal', () => {
    const anchor = line('manager', 'm1', 0, 2);

    it('refuses a part whose own line is zero in every KPI', () => {
        expect(partHasTotal([anchor, line('manager', 'm1', 0, 2)], anchor)).toBe(false);
    });

    it('passes when some KPI of the own line is above zero, also as text', () => {
        expect(partHasTotal([anchor, line('manager', 'm1', '5', 2)], anchor)).toBe(true);
    });

    it('does not count another subject or a child with an amount', () => {
        expect(
            partHasTotal(
                [anchor, line('manager', 'm2', 9, 2), line('partner', 'p1', 9, 3)],
                anchor,
            ),
        ).toBe(false);
    });
});
