import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { classifyKeys } from '../../characteristic-filter-keys';
import type { TypedKeyAggregate } from '../../characteristic-filter-keys';
import { CharacteristicFilterKeysService } from '../../characteristic-filter-keys.service';

const agg = (over: Partial<TypedKeyAggregate>): TypedKeyAggregate => ({
    key: 'k',
    count: 3,
    numbers: 0,
    bools: 0,
    texts: 0,
    boolTexts: 0,
    min: null,
    max: null,
    ...over,
});

describe('classifyKeys', () => {
    it('any number makes a number key with a range', () => {
        const [k] = classifyKeys(
            [agg({ numbers: 2, texts: 1, min: '1.5', max: '9' })],
            [],
            new Map(),
        );
        expect(k).toMatchObject({ kind: 'number', min: 1.5, max: 9, sampleValues: [] });
    });

    it('a key with catalog values is a reference, counted by its products', () => {
        const [k] = classifyKeys([agg({ texts: 1 })], [{ key: 'k', count: 7 }], new Map());
        expect(k).toMatchObject({ kind: 'reference', count: 7 });
    });

    it('boolean rows or true/false texts only make a boolean key', () => {
        const kinds = classifyKeys(
            [
                agg({ key: 'a', bools: 2 }),
                agg({ key: 'b', texts: 2, boolTexts: 2 }),
                agg({ key: 'c', bools: 1, texts: 1 }),
            ],
            [],
            new Map(),
        ).map(k => k.kind);
        expect(kinds).toEqual(['boolean', 'boolean', 'text']);
    });

    it('text keys carry at most five samples', () => {
        const samples = new Map([['k', ['1', '2', '3', '4', '5', '6']]]);
        const [k] = classifyKeys([agg({ texts: 6 })], [], samples);
        expect(k.sampleValues).toHaveLength(5);
    });
});

describe('CharacteristicFilterKeysService', () => {
    it('runs three bounded queries and merges them', async () => {
        const query = vi
            .fn()
            .mockResolvedValueOnce([agg({ key: 'size', numbers: 1, min: '1', max: '2' })])
            .mockResolvedValueOnce([{ key: 'color', count: 4 }])
            .mockResolvedValueOnce([]);
        const connection = { getRepository: () => ({ query }) } as never;
        const keys = await new CharacteristicFilterKeysService(connection).list(
            {} as RequestContext,
        );
        expect(keys.map(k => [k.key, k.kind])).toEqual([
            ['color', 'reference'],
            ['size', 'number'],
        ]);
        expect(query.mock.calls.every(c => /LIMIT \d+$/.test(c[0]))).toBe(true);
    });
});
