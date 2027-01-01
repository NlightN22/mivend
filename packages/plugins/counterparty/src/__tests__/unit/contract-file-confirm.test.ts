import { describe, expect, it } from 'vitest';

import { assertConfirmation } from '../../contract-file/contract-file-confirm.service';

const TODAY = '2027-01-10';

describe('assertConfirmation', () => {
    it.each(['own-form', 'client-form'])(
        'accepts the origin %s with a past or current day',
        origin => {
            expect(() => assertConfirmation(origin, '2027-01-10', TODAY)).not.toThrow();
            expect(() => assertConfirmation(origin, '2026-12-31', TODAY)).not.toThrow();
        },
    );

    it('refuses an unknown origin', () => {
        expect(() => assertConfirmation('scan', '2027-01-01', TODAY)).toThrow(/origin/);
    });

    it.each(['2027-01-11', '2026-02-30', '2026-13-01', '10.01.2027', '', '2027-1-1'])(
        'refuses the signing day %j',
        day => {
            expect(() => assertConfirmation('own-form', day, TODAY)).toThrow(/signing date/);
        },
    );
});
