import { describe, expect, it } from 'vitest';
import { createI18n } from 'vue-i18n';
import en from '../../i18n/en/salesDynamics';
import ru from '../../i18n/ru/salesDynamics';
import { formatAxisTick } from '../../i18n/formatAxis';

describe('sales dynamics axis templates through vue-i18n', () => {
    it.each([
        ['en', 'en-US', '750K'],
        ['ru', 'ru-RU', '750 тыс.'],
    ])('keeps the number placeholder for %s', (locale, tag, expected) => {
        const i18n = createI18n({
            legacy: false,
            locale,
            messages: { en: { salesDynamics: en }, ru: { salesDynamics: ru } },
        });
        const t = i18n.global.t;
        const text = formatAxisTick(
            750_000,
            {
                thousand: t('salesDynamics.axisThousand', { n: '{n}' }),
                million: t('salesDynamics.axisMillion', { n: '{n}' }),
            },
            tag,
        );
        expect(text).toBe(expected);
    });
});
