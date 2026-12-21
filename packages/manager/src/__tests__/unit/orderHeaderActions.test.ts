import { describe, expect, it } from 'vitest';
import { headerActions, type HeaderActionInputs } from '../../utils/orderHeaderActions';

const base: HeaderActionInputs = {
    canConfirm: true,
    confirm: { offered: true, allowed: true, reason: null },
    reserved: false,
    termPending: false,
    canExtend: true,
    canSeeChecks: true,
    cancelOffered: true,
    cancelAllowed: true,
    canCut: false,
    cutAllowed: true,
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

    it('keeps release and extend visible after confirming and disables what the caller may not do', () => {
        const disabled = (i: Partial<HeaderActionInputs>): string[] =>
            headerActions({ ...base, ...i }, false)
                .menu.filter(m => m.disabled)
                .map(m => m.key);
        expect(keys({})).toEqual(['recompute', ...LISTS]);
        expect(keys({ reserved: true })).toEqual(['recompute', ...LISTS, 'release', 'extend']);
        expect(disabled({ reserved: true })).toEqual([]);
        expect(disabled({ reserved: true, canExtend: false })).toEqual(['extend']);
        expect(disabled({ reserved: true, canConfirm: false })).toEqual(['recompute', 'release']);
        expect(keys({ reserved: true, termPending: true })).toEqual([
            'recompute',
            ...LISTS,
            'release',
        ]);
    });

    it('offers the cut to available stock only when it applies', () => {
        expect(keys({})).not.toContain('cut');
        expect(keys({ canCut: true })).toEqual(['recompute', 'cut', ...LISTS]);
        const refused = headerActions({ ...base, canCut: true, cutAllowed: false }, false);
        expect(refused.menu.find(m => m.key === 'cut')?.disabled).toBe(true);
        expect(refused.notes).toHaveLength(1);
    });

    it('offers recompute only to a caller who can read checks', () => {
        expect(keys({ canSeeChecks: false })).toEqual(LISTS);
    });

    it('shows cancel for a cancellable order, inactive and explained without the right', () => {
        expect(headerActions({ ...base, cancelOffered: false }, false).cancel).toBe(false);
        const allowed = headerActions(base, false);
        expect([allowed.cancel, allowed.cancelDisabled, allowed.notes]).toEqual([true, false, []]);
        const refused = headerActions({ ...base, cancelAllowed: false }, false);
        expect([refused.cancel, refused.cancelDisabled]).toEqual([true, true]);
        expect(refused.notes).toHaveLength(1);
    });

    it('explains an inactive release or extend', () => {
        const none = headerActions({ ...base, reserved: true, canExtend: false }, false);
        expect(none.notes).toHaveLength(1);
        expect(headerActions({ ...base, reserved: true }, false).notes).toEqual([]);
    });

    it('moves confirm and cancel into the menu on mobile, with the same gates', () => {
        const m = headerActions(base, true);
        expect([m.confirm, m.cancel]).toEqual([false, false]);
        expect(m.menu.map(i => i.key)).toEqual(['confirm', 'recompute', ...LISTS, 'cancel']);
        expect(keys({ cancelOffered: false, confirm: hidden }, true)).toEqual([
            'recompute',
            ...LISTS,
        ]);
        expect(headerActions({ ...base, confirm: refused }, true).menu[0]?.disabled).toBe(true);
        const cancel = headerActions({ ...base, cancelAllowed: false }, true).menu.at(-1);
        expect([cancel?.key, cancel?.disabled]).toEqual(['cancel', true]);
    });
});
