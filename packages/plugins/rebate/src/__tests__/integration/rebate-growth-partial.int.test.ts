import { describe, expect, it } from 'vitest';

import type { RebateBasis } from '../../rebate-basis';
import {
    ctx,
    db,
    growthBases,
    installAssortmentHarness,
    setTurnover,
    turnoverReads,
} from './rebate-assortment-harness';

installAssortmentHarness();

const basis = (patch: Partial<RebateBasis>): RebateBasis =>
    ({
        uuid: '88888888-8888-4888-8888-888888888888',
        partnerUuid: '11111111-1111-4111-8111-111111111111',
        currency: 'RUB',
        metric: 'growth',
        growth: { basePeriod: 'year-before', minimumBase: null },
        exitedOn: null,
        countedFrom: null,
        ...patch,
    }) as RebateBasis;

const stored = (): Promise<Array<{ from: string; to: string }>> =>
    db.query(
        `SELECT "baseFrom"::text AS "from", "baseTo"::text AS "to" FROM rebate_growth_base ORDER BY id`,
    );

describe('growth base of a participant who counts only part of the interval', () => {
    it('reads the base over the same days as the counted ones, and the whole interval otherwise', async () => {
        setTurnover({ '2026-02-15': 40_000, '2026-01-01': 100_000 });
        await growthBases.fix(
            ctx,
            basis({ countedFrom: '2027-02-15' }),
            '2027-01-01',
            '2027-03-31',
            '2027-04-02',
        );
        expect(turnoverReads).toContain('2026-02-15');
        expect(await stored()).toEqual([{ from: '2026-02-15', to: '2026-03-31' }]);
        await db.query('TRUNCATE rebate_growth_base');
        await growthBases.fix(
            ctx,
            basis({ uuid: '99999999-9999-4999-8999-999999999999', exitedOn: '2027-02-28' }),
            '2027-01-01',
            '2027-03-31',
            '2027-04-02',
        );
        expect(await stored()).toEqual([{ from: '2026-01-01', to: '2026-02-28' }]);
        await db.query('TRUNCATE rebate_growth_base');
        await growthBases.fix(ctx, basis({}), '2027-01-01', '2027-03-31', '2027-04-02');
        expect(await stored()).toEqual([{ from: '2026-01-01', to: '2026-03-31' }]);
    });
});
