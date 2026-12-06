import { describe, expect, it } from 'vitest';

import en from '../../i18n/en/salesPlans';
import ru from '../../i18n/ru/salesPlans';
import { FACT_REASONS, factReasonKey } from '../../utils/salesPlanFactReason';
import { monthLabel } from '../../utils/totalPeriodLabel';

const REASONS = [
    'product range not counted',
    'customers hidden',
    'period not started',
    'no customer set',
    'fact request too large',
    'analytics unavailable',
    'unsupported filter',
    'empty slice set',
    'no analytics right',
];

describe('count fact texts', () => {
    it('writes a month in words, not as an ISO month', () => {
        expect(monthLabel('2027-01')).not.toContain('2027-01');
        expect(monthLabel('2027-01')).toContain('2027');
    });

    it.each(['en', 'ru'] as const)('has a %s text for every reason the server can send', lang => {
        const texts = (lang === 'en' ? en : ru).fact.reason as Record<string, string>;
        for (const reason of REASONS) {
            expect(FACT_REASONS).toContain(reason);
            const key = factReasonKey(reason).split('.').pop() as string;
            expect(texts[key], `${lang}:${reason}`).toBeTruthy();
        }
    });

    it('falls back to the general text for an unknown or missing reason', () => {
        expect(factReasonKey('something new')).toBe('salesPlans.fact.reason.unknown');
        expect(factReasonKey(null)).toBe('salesPlans.fact.reason.unknown');
    });
});
