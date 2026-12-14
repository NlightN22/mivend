import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/partnerLifecycle';
import ru from '../../i18n/ru/partnerLifecycle';
import {
    LIFECYCLE_STATES,
    lifecycleErrorKey,
    lifecycleReasonKey,
    lifecycleStateKey,
    lifecycleVariant,
} from '../../api/partnerLifecycle';
import { AdminApiError } from '../../api/client';

describe('partner lifecycle labels', () => {
    it('every state has a variant and a label in both languages', () => {
        for (const state of LIFECYCLE_STATES) {
            expect(lifecycleVariant(state)).not.toBe('neutral');
            expect(en.states[state]).toBeTruthy();
            expect(ru.states[state]).toBeTruthy();
            expect(lifecycleStateKey(state)).toBe(`partners.lifecycle.states.${state}`);
        }
    });

    it('an unknown state from a newer server is shown neutral and as unknown', () => {
        expect(lifecycleVariant('sleeping')).toBe('neutral');
        expect(lifecycleStateKey('sleeping')).toBe('partners.lifecycle.states.unknown');
    });

    it('the reason codes of the server reference are translated in both languages', () => {
        expect(Object.keys(en.reasons).sort()).toEqual(Object.keys(ru.reasons).sort());
        expect(lifecycleReasonKey('price')).toBe('partners.lifecycle.reasons.price');
    });

    it('maps the server refusals to messages and anything else to a generic one', () => {
        const refusal = new AdminApiError('x', { code: 'PARTNER_LIFECYCLE_FOLLOW_UP_PAST' });
        expect(lifecycleErrorKey(refusal)).toBe('partners.lifecycle.errors.followUpPast');
        expect(lifecycleErrorKey(new Error('boom'))).toBe('partners.lifecycle.errors.saveFailed');
    });
});
