import { describe, expect, it } from 'vitest';
import { confirmControl } from '../../utils/confirmControl';

const yes = { allowed: true, reasons: [] };

describe('confirmControl', () => {
    it('offers an enabled confirm when the server allows it', () => {
        expect(confirmControl(true, false, yes)).toEqual({
            offered: true,
            allowed: true,
            reason: null,
        });
    });

    it('keeps a refused confirm visible and names every reason', () => {
        const control = confirmControl(true, false, {
            allowed: false,
            reasons: ['HELD_BY_CHECKS', 'NO_ERP_USER'],
        });
        expect([control.offered, control.allowed]).toEqual([true, false]);
        expect(control.reason).toContain('the order is held by its checks');
        expect(control.reason).toContain('your account has no ERP user');
    });

    it('stays visible but disabled when the server did not answer', () => {
        const control = confirmControl(true, false, 'unavailable');
        expect([control.offered, control.allowed]).toEqual([true, false]);
        expect(control.reason).toBeTruthy();
    });

    it('is not offered without the right, on a reserved or cancelled order, or before the answer', () => {
        expect(confirmControl(false, false, yes).offered).toBe(false);
        expect(confirmControl(true, true, yes).offered).toBe(false);
        expect(confirmControl(true, false, null).offered).toBe(false);
        expect(
            confirmControl(true, false, { allowed: false, reasons: ['CANCELLED'] }).offered,
        ).toBe(false);
    });
});
