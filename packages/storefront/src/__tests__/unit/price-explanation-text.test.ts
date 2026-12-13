import { describe, expect, it } from 'vitest';
import en from '../../i18n/en';
import ru from '../../i18n/ru';
import { explanationText } from '../../pages/orders/priceExplanationText';
import type { LinePriceExplanation } from '../../pages/orders/usePriceExplanation';

const base: LinePriceExplanation = {
    sourceKind: 'list',
    sourceNumber: null,
    sourceTitle: null,
    percent: null,
    referencePrice: 1000,
    price: 930,
};
const untitled = (n: string): string => `Terms ${n}`;
const lookup = (messages: unknown, path: string): unknown =>
    path
        .split('.')
        .reduce<unknown>(
            (node, part) =>
                node && typeof node === 'object'
                    ? (node as Record<string, unknown>)[part]
                    : undefined,
            messages,
        );

describe('price explanation sentence selection', () => {
    it.each([
        [{ sourceKind: 'list' }, 'orders.explain.list.plain'],
        [{ sourceKind: 'list', percent: 5 }, 'orders.explain.list.plain'],
        [{ sourceKind: 'volume', percent: 3 }, 'orders.explain.volume.percent'],
        [{ sourceKind: 'volume' }, 'orders.explain.volume.plain'],
        [{ sourceKind: 'promo', percent: 3 }, 'orders.explain.promo.percent'],
        [{ sourceKind: 'marketing', percent: 3 }, 'orders.explain.marketing.percent'],
        [{ sourceKind: 'personal', percent: 7 }, 'orders.explain.personal.percent'],
        [
            { sourceKind: 'personal', percent: 7, sourceTitle: 'Spring' },
            'orders.explain.personal.named',
        ],
        [
            { sourceKind: 'personal', percent: 7, sourceNumber: '2000000001' },
            'orders.explain.personal.named',
        ],
        [{ sourceKind: 'something-new', percent: 7 }, 'orders.explain.list.plain'],
    ])('%j gives %s', (over, key) => {
        expect(explanationText({ ...base, ...over }, untitled).key).toBe(key);
    });

    it('names the special terms by title, else as untitled terms with the number', () => {
        const titled = explanationText(
            { ...base, sourceKind: 'personal', percent: 7, sourceTitle: 'Spring' },
            untitled,
        );
        expect(titled.params).toEqual({ percent: 7, name: 'Spring' });
        const numbered = explanationText(
            { ...base, sourceKind: 'personal', percent: 7.5, sourceNumber: '2000000001' },
            untitled,
        );
        expect(numbered.params).toEqual({ percent: 7.5, name: 'Terms 2000000001' });
    });

    it('every sentence exists in both languages', () => {
        const kinds = ['list', 'personal', 'marketing', 'volume', 'promo'];
        const keys = [
            'orders.explain.link',
            'orders.explain.none',
            'orders.explain.failed',
            ...kinds.map(k => `orders.explain.${k}.plain`),
            ...kinds.filter(k => k !== 'list').map(k => `orders.explain.${k}.percent`),
            'orders.explain.personal.named',
        ];
        for (const messages of [en, ru]) {
            for (const key of keys) expect(typeof lookup(messages, key), key).toBe('string');
        }
    });
});
