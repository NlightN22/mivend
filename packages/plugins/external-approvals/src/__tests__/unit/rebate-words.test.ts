import { describe, expect, it } from 'vitest';

import { scopeConditions } from '../../rebate-agreement/rebate-words';

const rule = (sliceKey: string, values: string[], exclude = false) => ({
    sliceKey,
    operator: 'in',
    values,
    exclude,
});

describe('participant conditions in words', () => {
    it('names the criteria and their values in Russian', () => {
        const result = scopeConditions({
            match: 'all',
            criteria: [rule('partner.status', ['active'])],
            groups: [{ match: 'any', criteria: [rule('partner.group', ['Опт'], true)] }],
        });
        expect(result?.criteria[0]).toEqual({
            title: 'Статус партнёра',
            comparison: 'in',
            values: ['Активный'],
            valuesTotal: 1,
            exclude: false,
        });
        expect(result?.groups[0].criteria[0].title).toBe('Группа контрагентов');
    });

    it.each([
        ['a criterion without a title', rule('partner.unknown', ['x'])],
        ['a status without a word', rule('partner.status', ['lead'])],
    ])('sends nothing rather than a part for %s', (_name, broken) => {
        const rules = {
            match: 'all' as const,
            criteria: [rule('partner.member', ['Партнёр 1']), broken],
            groups: [],
        };
        expect(scopeConditions(rules)).toBeNull();
    });
});
