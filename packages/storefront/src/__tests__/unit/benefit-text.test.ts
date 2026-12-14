import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/cart';
import ru from '../../i18n/ru/cart';
import { benefitText } from '../../utils/benefitText';

const untitled = (number: string): string => `Terms ${number}`;

describe('benefitText', () => {
    it('names a published personal term and words the other sources by kind', () => {
        expect(
            benefitText({ sourceKind: 'personal', sourceTitle: 'Spring', percent: 7 }, untitled),
        ).toEqual({ key: 'benefits.named', params: { percent: 7, name: 'Spring' } });
        expect(
            benefitText({ sourceKind: 'personal', sourceNumber: '12', percent: 7 }, untitled).params
                .name,
        ).toBe('Terms 12');
        expect(benefitText({ sourceKind: 'volume', percent: 8.333 }, untitled)).toEqual({
            key: 'benefits.volume',
            params: { percent: 8.33 },
        });
        expect(benefitText({ sourceKind: 'unknown', percent: 5 }, untitled).key).toBe(
            'benefits.personal',
        );
    });

    it('has every benefit string in both languages', () => {
        expect(Object.keys(ru.benefits).sort()).toEqual(Object.keys(en.benefits).sort());
    });
});
