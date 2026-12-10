import { beforeEach, describe, expect, it, vi } from 'vitest';
import enPartners from '../../i18n/en/partners';
import ruPartners from '../../i18n/ru/partners';
import { AdminApiError } from '../../api/client';
import { hasReviewCondition, toggleReviewCondition } from '../../api/partnersList';
import { STRUCTURE_ERRORS, operationKey, reviewReasonKey } from '../../api/partnerStructure';
import { partnerErrorKey } from '../../api/partners';

const api = vi.hoisted(() => ({
    move: vi.fn(),
    split: vi.fn(),
    merge: vi.fn(),
    resolve: vi.fn(),
}));

vi.mock('../../api/partnerStructure', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/partnerStructure')>()),
    movePartnerCounterparty: api.move,
    splitPartner: api.split,
    mergePartners: api.merge,
    resolvePartnerReview: api.resolve,
}));
vi.mock('../../api/partners', async importOriginal => ({
    ...(await importOriginal<typeof import('../../api/partners')>()),
    fetchPartnerCounterparties: vi.fn().mockResolvedValue({ items: [], totalItems: 0 }),
}));

import { usePartnerStructureDialog } from '../../composables/usePartnerStructureDialog';

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}
const partner = { id: '1', name: 'Alpha' };

describe('partner structure mapping', () => {
    it('keeps the catalogues in step in en and ru', () => {
        expect(keys(ruPartners).sort()).toEqual(keys(enPartners).sort());
    });

    it('translates a review reason by code and falls back for an unknown one', () => {
        expect(reviewReasonKey('oversized')).toBe('partners.review.reasons.oversized');
        expect(reviewReasonKey('something-new')).toBe('partners.review.reasons.unknown');
    });

    it('translates an operation by code and falls back for an unknown one', () => {
        expect(operationKey('review-resolve')).toBe('partners.structure.operations.review-resolve');
        expect(operationKey('x')).toBe('partners.structure.operations.unknown');
    });

    it('has a message in both languages for every structure error code', () => {
        for (const [code, key] of Object.entries(STRUCTURE_ERRORS)) {
            const name = key.replace('partners.errors.', '');
            expect(enPartners.errors).toHaveProperty(name);
            expect(ruPartners.errors).toHaveProperty(name);
            expect(partnerErrorKey(new AdminApiError('x', { code }), 'fb')).toBe(key);
        }
    });

    it('toggles the needs-review condition and keeps the other ones', () => {
        const other = { columnKey: 'name', operator: 'contains' as const, value: 'a' };
        const on = toggleReviewCondition([other]);
        expect(hasReviewCondition(on)).toBe(true);
        expect(toggleReviewCondition(on)).toEqual([other]);
    });
});

describe('usePartnerStructureDialog', () => {
    beforeEach(() => vi.clearAllMocks());

    it('needs a reason, a counterparty and a target before it continues a move', () => {
        const f = usePartnerStructureDialog('move', partner);
        expect(f.canContinue.value).toBe(false);
        f.reason.value = 'why';
        f.toggle('10');
        expect(f.canContinue.value).toBe(false);
        f.target.value = { id: '2', name: 'Beta' };
        expect(f.canContinue.value).toBe(true);
    });

    it('selects one counterparty for a move and several for a split', () => {
        const move = usePartnerStructureDialog('move', partner);
        move.toggle('10');
        move.toggle('11');
        expect(move.selectedIds.value).toEqual(['11']);
        const split = usePartnerStructureDialog('split', partner);
        split.toggle('10');
        split.toggle('11');
        split.toggle('10');
        expect(split.selectedIds.value).toEqual(['11']);
    });

    it('does not reach the confirmation without a reason', () => {
        const f = usePartnerStructureDialog('resolve', partner);
        f.toConfirm();
        expect(f.step.value).toBe('form');
        f.reason.value = '  checked ';
        f.toConfirm();
        expect(f.step.value).toBe('confirm');
    });

    it('sends the trimmed reason and the target of a merge', async () => {
        const f = usePartnerStructureDialog('merge', partner);
        f.reason.value = ' dup ';
        f.target.value = { id: '2', name: 'Beta' };
        expect(await f.submit()).toBe(true);
        expect(api.merge).toHaveBeenCalledWith('1', '2', 'dup');
    });

    it('turns a server refusal into a translated message and goes back to the form', async () => {
        api.resolve.mockRejectedValueOnce(
            new AdminApiError('no', { code: 'PARTNER_STRUCTURE_CHANGED' }),
        );
        const f = usePartnerStructureDialog('resolve', partner);
        f.reason.value = 'ok';
        f.toConfirm();
        expect(await f.submit()).toBe(false);
        expect(f.error.value).toBe('partners.errors.structureChanged');
        expect(f.step.value).toBe('form');
    });
});
