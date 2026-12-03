import { describe, expect, it } from 'vitest';

import { customersSql, TEAM, TODAY } from '../../product/control-uncovered-list-query';

describe('customersSql', () => {
    it('reads the day and the team from named parameters and never inlines them', () => {
        const sql = customersSql();
        expect(sql).toContain(`:${TODAY}::date`);
        expect(sql).toContain(`:${TEAM}::text[] IS NULL`);
        expect(sql).not.toMatch(/\$\d/);
    });
});
