import { describe, expect, it } from 'vitest';

import { MatchRank, foldKey, rankMatch, searchVariants, swapLayout } from '../../lang-search';

// Each pair must fold to the same key: the typed text finds the stored name.
const SAME_KEY: ReadonlyArray<readonly [typed: string, stored: string]> = [
    ['привет', 'Привет'],
    ['ПРИВЕТ', 'привет'],
    ['елка', 'Ёлка'],
    ['ЁЛКА', 'елка'],
    ['semen', 'Семён'],
    ['shchukin', 'Щукин'],
    ['schukin', 'Щукин'],
    ['shukin', 'Щукин'],
    ['shukin', 'Шукин'],
    ['yuriy', 'Юрий'],
    ['iurii', 'Юрий'],
    ['yablokov', 'Яблоков'],
    ['khleb', 'Хлеб'],
    ['hleb', 'Хлеб'],
    ['xleb', 'Хлеб'],
    ['obekt', 'Объект'],
    ["ob'ekt", 'Объект'],
    ['tsement', 'Цемент'],
    ['zhukov', 'Жуков'],
    ['chaika', 'Чайка'],
    ['moskva', 'Москва'],
    ['Komponent M', 'Компонент-М'],
    ['компонент m', 'Компонент-М'],
    ['Компонент_М', 'компонент м'],
    ['maria', 'Мария'],
    ['yolka', 'Ёлка'],
    ['pyotr', 'Пётр'],
    ['petr', 'Пётр'],
    ['  two   words ', 'two words'],
    ['AB-123', 'ab 123'],
    ['a  b', 'A_B'],
    ['ЪЬ7', '7'],
    ['Щ', 'sh'],
];

describe('foldKey', () => {
    it.each(SAME_KEY)('folds "%s" and "%s" to one key', (typed, stored) => {
        expect(foldKey(typed)).toBe(foldKey(stored));
    });

    it.each([
        ['Привет', 'privet'],
        ['Юрий', 'uri'],
        ['Щукин', 'wukin'],
        ['Жуков', 'jukov'],
        ['Хлеб', 'hleb'],
        ['Цемент', 'cement'],
        ['Чайка', 'qaika'],
        ['Объект', 'obekt'],
        ['7707083893', '7707083893'],
        ['AB-123', 'ab 123'],
        ['100%', '100'],
        ['a_b', 'a b'],
        ['aaa bbb', 'a b'],
        ['É Ünï', 'n'],
        ['日本', ''],
    ])('folds %j to %j', (input, key) => {
        expect(foldKey(input)).toBe(key);
    });

    it('keeps digits and codes, drops signs alone, and handles empty and blank input', () => {
        expect(foldKey('')).toBe('');
        expect(foldKey('   \t ')).toBe('');
        expect(foldKey('ъь')).toBe('');
        expect(foldKey('!!!')).toBe('');
        expect(foldKey('ИНН 7707083893')).toBe('in 7707083893');
    });

    it('is not idempotent (sh, ch and ts markers are letters again on a second pass): fold raw text once', () => {
        expect(foldKey(foldKey('Щукин'))).not.toBe(foldKey('Щукин'));
    });

    it('folds a very long input in one pass without failing', () => {
        const long = 'Щукин-Хлеб '.repeat(5000);
        const key = foldKey(long);
        expect(key.startsWith('wukin hleb wukin')).toBe(true);
        expect(key.length).toBeLessThan(long.length);
    });
});

describe('swapLayout', () => {
    it.each([
        ['ghbdtn', 'привет'],
        ['руддщ', 'hello'],
        ['Ghbdtn Vbh', 'Привет Мир'.toLowerCase()],
        ['ntcn', 'тест'],
        ['d;', 'вж'],
        [';erjd', 'жуков'],
        [':erjd', 'жуков'],
        ['"kbr', 'элик'],
        ['{ktf', 'хлеа'],
        ['<hfn', 'брат'],
        ['>hbq', 'юрий'],
    ])('swaps %j to %j', (input, swapped) => {
        expect(swapLayout(input).toLowerCase()).toBe(swapped);
    });

    it('leaves digits, mixed-script words and words of no letters alone', () => {
        expect(swapLayout('123')).toBe('123');
        expect(swapLayout('abc123')).toBe('фис123');
        expect(swapLayout('abcабв')).toBe('abcабв');
        expect(swapLayout('')).toBe('');
    });

    it('round-trips a plain letter word', () => {
        for (const word of ['hello', 'world', 'привет', 'мир']) {
            expect(swapLayout(swapLayout(word))).toBe(word);
        }
    });
});

describe('searchVariants', () => {
    it('returns the folded query and its other-layout form, at most two and never empty', () => {
        expect(searchVariants('ghbdtn')).toEqual(['ghbdtn', 'privet']);
        expect(searchVariants('привет')).toEqual(['privet', 'ghbdtn']);
        expect(searchVariants('7707')).toEqual(['7707']);
        expect(searchVariants('')).toEqual([]);
        expect(searchVariants('ъ')).toEqual([]);
        expect(searchVariants('%')).toEqual([]);
    });

    it('finds a name typed on the wrong layout with a shifted punctuation key', () => {
        expect(searchVariants(':erjd')).toContain(foldKey('Жуков'));
        expect(searchVariants(';erjd')).toContain(foldKey('Жуков'));
        expect(searchVariants('oerby')).toContain(foldKey('Щукин'));
    });

    it('reads a Latin c before e, i or y as ts', () => {
        expect(foldKey('cement')).toBe(foldKey('Цемент'));
        expect(foldKey('tsement')).toBe(foldKey('Цемент'));
        expect(foldKey('cirk')).toBe(foldKey('Цирк'));
        expect(foldKey('cat')).toBe(foldKey('кат'));
    });

    it('finds a stored name typed on the wrong layout in either direction', () => {
        expect(searchVariants('ghbdtn')).toContain(foldKey('Привет'));
        expect(searchVariants('руддщ')).toContain(foldKey('Hello'));
    });

    it('caps a very long query', () => {
        expect(searchVariants('щ'.repeat(10_000))[0].length).toBeLessThanOrEqual(1);
    });
});

describe('rankMatch', () => {
    const key = (name: string): string => foldKey(name);

    it('ranks exact before prefix before contains before none', () => {
        const v = searchVariants('кот');
        expect(rankMatch(key('Кот'), v)).toBe(MatchRank.Exact);
        expect(rankMatch(key('Котёнок'), v)).toBe(MatchRank.Prefix);
        expect(rankMatch(key('Скотч'), v)).toBe(MatchRank.Contains);
        expect(rankMatch(key('Мышь'), v)).toBe(MatchRank.None);
    });

    it('orders a list the way the picker shows it', () => {
        const names = ['Скотч', 'Котёнок', 'Кот', 'Мышь'];
        const v = searchVariants('kot');
        const ranked = names
            .map(n => [n, rankMatch(key(n), v)] as const)
            .filter(([, r]) => r !== MatchRank.None)
            .sort((a, b) => a[1] - b[1])
            .map(([n]) => n);
        expect(ranked).toEqual(['Кот', 'Котёнок', 'Скотч']);
    });

    it('takes the best of both variants and matches nothing for no variants', () => {
        expect(rankMatch(key('Привет'), searchVariants('ghbdtn'))).toBe(MatchRank.Exact);
        expect(rankMatch(key('Привет'), [])).toBe(MatchRank.None);
    });
});
