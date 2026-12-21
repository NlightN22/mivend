import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/externalApprovals';
import ru from '../../i18n/ru/externalApprovals';
import {
    isPrepaymentRequestShown,
    prepaymentStateKey,
    prepaymentStateVariant,
} from '../../api/orderPrepaymentApproval';

describe('prepayment credit request view', () => {
    it('shows the button only for a requestable order without a request and a staff right', () => {
        const open = { canRequest: true, state: null };
        expect(isPrepaymentRequestShown(open)).toBe(true);
        expect(isPrepaymentRequestShown({ canRequest: false, state: null })).toBe(false);
        expect(isPrepaymentRequestShown({ canRequest: true, state: 'waiting' })).toBe(false);
        expect(isPrepaymentRequestShown(null)).toBe(false);
    });

    it('maps each state to a translated key in both languages and a badge variant', () => {
        for (const state of ['waiting', 'approved', 'rejected'] as const) {
            expect(prepaymentStateKey(state)).toBe(`externalApprovals.prepayment.state.${state}`);
            expect(en.prepayment.state[state]).toBeTruthy();
            expect(ru.prepayment.state[state]).toBeTruthy();
        }
        expect(prepaymentStateKey('other')).toBeNull();
        expect(prepaymentStateKey(null)).toBeNull();
        expect(prepaymentStateVariant('approved')).toBe('success');
        expect(prepaymentStateVariant('rejected')).toBe('danger');
        expect(prepaymentStateVariant('waiting')).toBe('warning');
    });
});
