import { describe, expect, it } from 'vitest';
import { creditContractSql } from '@mivend/plugin-counterparty';

import { AGING_CTE } from '../../settlement-shop.sql';
import { AGING_SET_CTE } from '../../manager-card-aging.sql';
import { PAID_AGING_CTE } from '../../rebate-paid-aging.sql';

describe('aging of a non-credit contract', () => {
    it.each([
        ['shop', AGING_CTE],
        ['manager card', AGING_SET_CTE],
        ['rebate paid', PAID_AGING_CTE],
    ])('%s aging uses the one credit rule and gives the opening balance no due date', (_n, sql) => {
        expect(sql).toContain(creditContractSql('c'));
        expect(sql).toContain('CASE WHEN bal.credit THEN to_timestamp(0) END');
    });
});
