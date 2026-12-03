import { describe, expect, it } from 'vitest';

import {
    draftRangeCte,
    newScope,
    storedRangeCte,
    uncoveredCtes,
} from '../../product/control-uncovered-sql';
import { SqlParams } from '../../product/product-rule-sql';

describe('uncovered pair SQL', () => {
    it('binds the day, the team, the channel and the customer as parameters in order', () => {
        const params = new SqlParams();
        const scope = newScope(params, '2026-12-03', ['erp-1'], 7, 9);
        expect(params.values).toEqual(['2026-12-03', ['erp-1'], 7, 9]);
        const sql = uncoveredCtes(scope);
        expect(sql).toContain('c."managerErpId" = ANY($2)');
        expect(sql).toContain('cg."channelId" = $3');
        expect(sql).toContain('c.id = $4');
    });

    it('leaves the channel and customer filters out when they are not asked for', () => {
        const params = new SqlParams();
        const sql = uncoveredCtes(newScope(params, '2026-12-03', null, null));
        expect(params.values).toHaveLength(2);
        expect(sql).not.toContain('cg."channelId" =');
        expect(sql).toContain('$2::text[] IS NULL');
    });

    it('counts only live products on the current day, from the stored range or the draft', () => {
        expect(storedRangeCte('$1', null)).toContain('p."deletedAt" IS NULL');
        expect(storedRangeCte('$1', '$3')).toContain('r."channelId" = $3');
        expect(draftRangeCte('$1', '$3')).toContain('FROM final_range');
    });
});
