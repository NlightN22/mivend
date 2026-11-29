import { describe, expect, it } from 'vitest';
import { buildBatchWhere } from '../../bulk-batch-list-filter';

describe('buildBatchWhere', () => {
    it('always scopes to allowed types and hides drafts', () => {
        const { sql, params } = buildBatchWhere(['a'], {});
        expect(sql).toContain('b."operationType" = ANY($1::text[])');
        expect(sql).toContain(`b.status <> 'draft'`);
        expect(params).toEqual([['a']]);
    });

    it('binds picker lists as arrays, never inlined', () => {
        const { sql, params } = buildBatchWhere(['a'], {
            filter: {
                operationTypes: ['a'],
                excludeStatuses: ["x' OR '1'='1"],
                statuses: [],
            },
        });
        expect(sql).toContain('b."operationType" = ANY($2::text[])');
        expect(sql).toContain('NOT (b.status = ANY($3::text[]))');
        expect(params).toEqual([['a'], ['a'], ["x' OR '1'='1"]]);
    });

    it('author lists are bound arrays and keep the operation-type scope', () => {
        const { sql, params } = buildBatchWhere(['a'], {
            filter: { createdByIds: ['1'], excludeCreatedByIds: ['2'] },
        });
        expect(sql).toContain('b."createdById" = ANY($2::text[])');
        expect(sql).toContain(
            '(b."createdById" IS NULL OR NOT (b."createdById" = ANY($3::text[])))',
        );
        expect(sql).toContain('b."operationType" = ANY($1::text[])');
        expect(params).toEqual([['a'], ['1'], ['2']]);
    });

    it('rejects a list over the cap, in every list field', () => {
        const big = Array.from({ length: 201 }, (_, i) => String(i));
        for (const key of [
            'operationTypes',
            'excludeOperationTypes',
            'statuses',
            'excludeStatuses',
            'createdByIds',
            'excludeCreatedByIds',
        ]) {
            expect(() => buildBatchWhere(['a'], { filter: { [key]: big } })).toThrow(/At most 200/);
        }
        expect(() =>
            buildBatchWhere(['a'], { filter: { createdByIds: big.slice(0, 200) } }),
        ).not.toThrow();
    });
});
