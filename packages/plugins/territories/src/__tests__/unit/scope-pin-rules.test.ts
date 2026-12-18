import { describe, expect, it } from 'vitest';
import {
    effectiveRangeCte,
    normalizeRules,
    planRuleChange,
    SqlParams,
    type ProductRuleInput,
    type StoredRule,
} from 'shared';
import { RequestContext } from '@vendure/core';

import { ProductRuleRowsService } from '../../product/product-rule-rows.service';
import { assertRuleShapes } from '../../product-scope/scope-pin-rules';

const UUID = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';
const pinned = (over: Partial<ProductRuleInput> = {}): ProductRuleInput => ({
    exclude: false,
    filter: {},
    productScopeUuid: UUID,
    scopeVersion: 1,
    ...over,
});
const code = (fn: () => void): unknown =>
    (() => {
        try {
            fn();
        } catch (e) {
            return (e as { extensions: { code: string } }).extensions.code;
        }
        return null;
    })();

const stored = (version: number): StoredRule => ({
    id: 1,
    exclude: false,
    validFrom: '2026-01-01',
    validTo: null,
    filter: {},
    productScopeUuid: UUID,
    scopeVersion: version,
});

describe('rule shape: inline or pinned, never both', () => {
    it('accepts an inline rule and a clean pinned rule', () => {
        expect(
            code(() => assertRuleShapes([{ exclude: false, filter: { namePart: 'bolt' } }])),
        ).toBeNull();
        expect(
            code(() => assertRuleShapes([pinned({ filter: { collectionIds: [] } })])),
        ).toBeNull();
    });

    it('refuses a pinned rule that also has own conditions or excludes', () => {
        const refused = 'PRODUCT_RULE_SCOPE_CONFLICT';
        expect(code(() => assertRuleShapes([pinned({ filter: { manufacturerIds: [1] } })]))).toBe(
            refused,
        );
        expect(code(() => assertRuleShapes([pinned({ exclude: true })]))).toBe(refused);
        expect(
            code(() => assertRuleShapes([{ exclude: false, filter: {}, scopeVersion: 2 }])),
        ).toBe(refused);
    });

    it('refuses a malformed uuid and a missing or non-positive version', () => {
        expect(code(() => assertRuleShapes([pinned({ productScopeUuid: 'x' })]))).toBe(
            'PRODUCT_SCOPE_NOT_FOUND',
        );
        for (const scopeVersion of [null, 0, 1.5]) {
            expect(code(() => assertRuleShapes([pinned({ scopeVersion })]))).toBe(
                'PRODUCT_SCOPE_VERSION_NOT_PUBLISHED',
            );
        }
    });

    it('the shared normalizer keeps a pin only where it is allowed', () => {
        expect(() => normalizeRules([pinned()])).toThrow('cannot pin');
        expect(normalizeRules([pinned()], 'The territory', true)[0]).toMatchObject({
            filter: {},
            productScopeUuid: UUID,
            scopeVersion: 1,
        });
    });
});

describe('planning with pins', () => {
    it('the same pin is kept, another version closes the old row and adds a new one', () => {
        const same = planRuleChange(
            [stored(1)],
            normalizeRules([pinned()], 'x', true),
            '2026-06-01',
        );
        expect(same.kept).toEqual([1]);
        expect(same.added).toEqual([]);
        const moved = planRuleChange(
            [stored(1)],
            normalizeRules([pinned({ scopeVersion: 2 })], 'x', true),
            '2026-06-01',
        );
        expect(moved.closed).toEqual([{ id: 1, validTo: '2026-06-01' }]);
        expect(moved.added).toHaveLength(1);
    });

    it('an unresolved pinned row never reaches the range SQL', () => {
        const row = { ...stored(1) };
        expect(() => effectiveRangeCte([row], '2026-01-01', new SqlParams())).toThrow('resolved');
    });
});

describe('the rows seam', () => {
    const ctx = {} as RequestContext;
    const scopes = {
        resolveVersion: async (_c: unknown, _u: string, version: number) =>
            version === 1
                ? {
                      rules: [
                          { exclude: false, kind: 'brand', filter: { manufacturerIds: [1] } },
                          { exclude: true, kind: 'sku', filter: { productIds: [9] } },
                      ],
                  }
                : null,
    } as never;
    const seam = new ProductRuleRowsService(scopes);

    it('leaves inline rows as they are and dates scope rows by the rule', async () => {
        const inline = {
            exclude: false,
            validFrom: '2026-01-01',
            validTo: null,
            filter: { namePart: 'ab' },
        };
        const rows = await seam.expand(ctx, [
            inline,
            { ...stored(1), validFrom: '2026-03-01', validTo: '2026-09-01' },
        ]);
        expect(rows[0]).toBe(inline);
        expect(rows.slice(1)).toEqual([
            expect.objectContaining({
                exclude: false,
                validFrom: '2026-03-01',
                validTo: '2026-09-01',
                fromScope: true,
                productScopeUuid: null,
            }),
            expect.objectContaining({
                exclude: true,
                filter: { productIds: [9] },
                fromScope: true,
            }),
        ]);
    });

    it('fails loudly when the pinned version cannot be resolved', async () => {
        await expect(seam.expand(ctx, [stored(5)])).rejects.toThrow('cannot be resolved');
    });
});
