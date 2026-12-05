import { describe, expect, it } from 'vitest';
import { headerActions, type HeaderActionInputs } from '../../utils/orderHeaderActions';

const base: HeaderActionInputs = {
    canConfirm: true,
    confirm: { offered: true, allowed: true, reason: null },
    reserved: false,
    termPending: false,
    canExtend: true,
    canSeeChecks: true,
    cancelVisible: true,
    canCut: false,
};
// The order's own proforma invoices and documents are reachable from the menu in every state.
const LISTS = ['proformas', 'documents'];
const keys = (i: Partial<HeaderActionInputs>, mobile = false): string[] =>
    headerActions({ ...base, ...i }, mobile).menu.map(m => m.key);

describe('header action gating', () => {
    const hidden = { offered: false, allowed: false, reason: null };
    const refused = { offered: true, allowed: false, reason: 'why' };

    it('shows confirm whenever it is offered, refused or not', () => {
        expect(headerActions(base, false).confirm).toBe(true);
        expect(headerActions({ ...base, confirm: refused }, false).confirm).toBe(true);
        expect(headerActions({ ...base, confirm: hidden }, false).confirm).toBe(false);
    });

    it('offers release to a confirmer and extend only with an extension limit, after confirming', () => {
        expect(keys({})).toEqual(['recompute', ...LISTS]);
        expect(keys({ reserved: true })).toEqual(['recompute', ...LISTS, 'release', 'extend']);
        expect(keys({ reserved: true, canExtend: false })).toEqual([
            'recompute',
            ...LISTS,
            'release',
        ]);
        expect(keys({ reserved: true, canConfirm: false })).toEqual([
            'recompute',
            ...LISTS,
            'extend',
        ]);
    });

    it('offers the cut to available stock only when it applies', () => {
        expect(keys({})).not.toContain('cut');
        expect(keys({ canCut: true })).toEqual(['recompute', 'cut', ...LISTS]);
    });

    it('offers recompute only to a caller who can read checks', () => {
        expect(keys({ canSeeChecks: false })).toEqual(LISTS);
    });

    it('shows cancel only when the caller may and the order is cancellable', () => {
        expect(headerActions({ ...base, cancelVisible: false }, false).cancel).toBe(false);
        expect(headerActions(base, false).cancel).toBe(true);
    });

    it('moves confirm and cancel into the menu on mobile, with the same gates', () => {
        const m = headerActions(base, true);
        expect([m.confirm, m.cancel]).toEqual([false, false]);
        expect(m.menu.map(i => i.key)).toEqual(['confirm', 'recompute', ...LISTS, 'cancel']);
        expect(keys({ cancelVisible: false, confirm: hidden }, true)).toEqual([
            'recompute',
            ...LISTS,
        ]);
        expect(headerActions({ ...base, confirm: refused }, true).menu[0]?.disabled).toBe(true);
    });
});
