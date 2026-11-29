import { describe, expect, it } from 'vitest';
import { memberClauses } from '../../change-journal.service';

describe('memberClauses', () => {
    it('rejects a list longer than the shared cap', () => {
        const many = Array.from({ length: 201 }, (_, i) => String(i));
        expect(() => memberClauses('"action"', many, null, 0)).toThrow(/At most/);
        expect(() => memberClauses('"action"', null, many, 0)).toThrow(/At most/);
    });

    it('numbers include then exclude parameters from the base', () => {
        const { where, params } = memberClauses('"action"', ['a'], ['b'], 2);
        expect(where.join(' ')).toContain('$3::text[]');
        expect(where.join(' ')).toContain('$4::text[]');
        expect(params).toEqual([['a'], ['b']]);
    });
});
