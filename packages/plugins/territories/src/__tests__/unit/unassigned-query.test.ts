import { describe, expect, it } from 'vitest';

import { daysWithoutSql, sinceSql } from '../../unassigned-query';

describe('unassigned query SQL', () => {
    it('keeps the channel an integer literal so a client value cannot reach the SQL', () => {
        expect(sinceSql(3.9)).toContain('"sm"."channelId" = 3');
        expect(daysWithoutSql(7, '2026-11-30')).toContain("'2026-11-30'::date");
    });
});
