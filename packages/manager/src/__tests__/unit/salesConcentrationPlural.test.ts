import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import en from '../../i18n/en/salesConcentration';
import ru from '../../i18n/ru/salesConcentration';

describe('concentration class member count', () => {
    const t = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { salesConcentration: en }, ru: { salesConcentration: ru } },
    }).global.t;

    it('uses the singular for one counterparty in english', () => {
        expect(t('salesConcentration.classCounterparties', { count: 1 }, 1)).toBe('1 counterparty');
        expect(t('salesConcentration.classCounterparties', { count: 8 }, 8)).toBe(
            '8 counterparties',
        );
    });

    it('keeps the russian label for any count', () => {
        expect(
            t('salesConcentration.classCounterparties', { count: 1 }, { locale: 'ru', plural: 1 }),
        ).toBe('Контрагентов: 1');
    });
});
