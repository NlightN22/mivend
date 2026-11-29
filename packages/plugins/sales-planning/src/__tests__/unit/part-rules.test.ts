import { describe, expect, it } from 'vitest';

import { lockedLines, partKindOf, submitBlock, type PartLine } from '../../part-rules';
import type { PlanPartStatus } from '../../types';

// 1 dept > 2 head-1 > 3 mgr-1 > 4 customer > 5 brand; 2 > 6 mgr-2 (no customers); 1 > 7 head-2 (nothing below)
const line = (id: number, parentLineId: number | null, kind: PartLine['kind']): PartLine => ({
    id,
    parentLineId,
    kind,
});
const lines = [
    line(1, null, 'department'),
    line(2, 1, 'head'),
    line(3, 2, 'manager'),
    line(4, 3, 'customer'),
    line(5, 4, 'brand'),
    line(6, 2, 'manager'),
    line(7, 1, 'head'),
];
const states =
    (map: Record<number, PlanPartStatus>) =>
    (id: number): PlanPartStatus | null =>
        map[id] ?? null;
const base = { lines, owned: true, versionIsDraft: true };

describe('partKindOf', () => {
    it('only a department, a head and a manager line can anchor a part', () => {
        expect(partKindOf('head')).toBe('head');
        expect(partKindOf('customer')).toBeNull();
        expect(partKindOf('brand')).toBeNull();
    });
});

describe('submitBlock', () => {
    it('lets a manager submit the own part when it has lines below', () => {
        expect(submitBlock({ ...base, anchorLineId: 3, statusOf: states({}) })).toBeNull();
    });

    it('refuses a part with nothing below, a line that is not an anchor and a part the caller does not own', () => {
        expect(submitBlock({ ...base, anchorLineId: 6, statusOf: states({}) })).toBe('EMPTY');
        expect(submitBlock({ ...base, anchorLineId: 4, statusOf: states({}) })).toBe('NOT_ANCHOR');
        expect(submitBlock({ ...base, anchorLineId: 3, owned: false, statusOf: states({}) })).toBe(
            'NOT_OWNER',
        );
        expect(
            submitBlock({ ...base, anchorLineId: 3, versionIsDraft: false, statusOf: states({}) }),
        ).toBe('NOT_DRAFT');
    });

    it('holds a head package until every manager with content below is approved', () => {
        expect(submitBlock({ ...base, anchorLineId: 2, statusOf: states({}) })).toBe(
            'CHILDREN_NOT_APPROVED',
        );
        expect(
            submitBlock({ ...base, anchorLineId: 2, statusOf: states({ 3: 'submitted' }) }),
        ).toBe('CHILDREN_NOT_APPROVED');
        expect(submitBlock({ ...base, anchorLineId: 2, statusOf: states({ 3: 'returned' }) })).toBe(
            'CHILDREN_NOT_APPROVED',
        );
        expect(
            submitBlock({ ...base, anchorLineId: 2, statusOf: states({ 3: 'approved' }) }),
        ).toBeNull();
    });

    it('does not wait for a manager with no content below', () => {
        expect(
            submitBlock({
                ...base,
                anchorLineId: 2,
                statusOf: states({ 3: 'approved', 6: 'draft' }),
            }),
        ).toBeNull();
    });

    it('holds the department package until the heads with content are approved', () => {
        expect(submitBlock({ ...base, anchorLineId: 1, statusOf: states({ 3: 'approved' }) })).toBe(
            'CHILDREN_NOT_APPROVED',
        );
        expect(
            submitBlock({
                ...base,
                anchorLineId: 1,
                statusOf: states({ 3: 'approved', 2: 'approved' }),
            }),
        ).toBeNull();
    });

    it('is a no-op to submit twice, and an approved part cannot go up again', () => {
        expect(
            submitBlock({ ...base, anchorLineId: 3, statusOf: states({ 3: 'submitted' }) }),
        ).toBe('SUBMITTED');
        expect(submitBlock({ ...base, anchorLineId: 3, statusOf: states({ 3: 'approved' }) })).toBe(
            'APPROVED',
        );
        expect(
            submitBlock({ ...base, anchorLineId: 3, statusOf: states({ 3: 'returned' }) }),
        ).toBeNull();
        expect(
            submitBlock({ ...base, anchorLineId: 3, statusOf: states({ 3: 'rejected' }) }),
        ).toBeNull();
    });
});

describe('lockedLines', () => {
    it('locks the anchor and everything below it while the part is submitted or approved', () => {
        expect([...lockedLines(lines, [{ anchorLineId: 3, status: 'submitted' }])].sort()).toEqual([
            3, 4, 5,
        ]);
        expect([...lockedLines(lines, [{ anchorLineId: 2, status: 'approved' }])].sort()).toEqual([
            2, 3, 4, 5, 6,
        ]);
    });

    it('unlocks a returned part but keeps the approved parts inside it locked', () => {
        const locked = lockedLines(lines, [
            { anchorLineId: 2, status: 'returned' },
            { anchorLineId: 3, status: 'approved' },
        ]);
        expect([...locked].sort()).toEqual([3, 4, 5]);
    });
});
