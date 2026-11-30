import { describe, expect, it } from 'vitest';

import { daysWithoutSql, SINCE_SQL } from '../../unassigned-query';

describe('unassigned query SQL', () => {
    it('reads the last covered day from the pre-aggregated join, not a per-row subquery', () => {
        expect(SINCE_SQL).toContain('"lm"."lastTo"');
        expect(SINCE_SQL).not.toContain('SELECT');
        expect(daysWithoutSql('2026-11-30')).toContain("'2026-11-30'::date");
    });
});
