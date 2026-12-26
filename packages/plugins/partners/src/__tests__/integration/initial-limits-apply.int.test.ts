import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ContractAmendmentService, ContractVersionedEvent } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { InitialLimitsApplyService } from '../../initial-limits/initial-limits-apply.service';
import { InitialLimitsPlanService } from '../../initial-limits/initial-limits-plan.service';
import { InitialLimitsReportService } from '../../initial-limits/initial-limits-report.service';
import { ContractLimitApplyService } from '../../limit-change/contract-limit-apply.service';
import { ContractLimitStateService } from '../../limit-change/contract-limit-state.service';
import { creditKit, type CreditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the direct apply writes contracts, the partner figures and one journal row, all in one transaction per partner.
let f: PartnerFixture;
let kit: CreditKit;
let published: unknown[];
let failOnAmendment: number | null;
let calls: number;
let service: InitialLimitsApplyService;
let plans: InitialLimitsPlanService;
let reports: InitialLimitsReportService;

const turnover = (erpId: string, minor: number, documents: number): Promise<unknown> =>
    kit.sql(`INSERT INTO settlement_turnover_daily VALUES ($1, CURRENT_DATE - 5, '840', $2, $3)`, [
        erpId,
        minor,
        documents,
    ]);
const erpOf = async (id: number): Promise<string> =>
    (await kit.sql<{ erpId: string }>('SELECT "erpId" FROM counterparty WHERE id = $1', [id]))[0]
        .erpId;
const contracts = (): Promise<Array<Record<string, unknown>>> =>
    kit.sql(
        `SELECT id, "creditLimit", "debtDaysLimit", version, "creditChangeVersion", "intendedCreditLimit", "intendedDebtDaysLimit", "intendedVersion" FROM contract ORDER BY id`,
    );

beforeAll(async () => {
    f = await createPartnerFixture('partners_initial_limits_apply');
    kit = creditKit(() => f);
});
beforeEach(async () => {
    await f.reset();
    published = [];
    failOnAmendment = null;
    calls = 0;
    const real = new ContractAmendmentService(f.connection, f.numbering);
    const amendments = {
        append: async (...args: Parameters<ContractAmendmentService['append']>) => {
            calls += 1;
            if (failOnAmendment === calls) throw new Error('amendment write failed');
            return real.append(...args);
        },
    } as unknown as ContractAmendmentService;
    const apply = new ContractLimitApplyService(
        f.connection,
        amendments,
        { publish: (e: unknown) => published.push(e) } as never,
        new ContractLimitStateService(f.connection),
    );
    plans = new InitialLimitsPlanService(f.connection);
    reports = new InitialLimitsReportService(f.connection);
    service = new InitialLimitsApplyService(f.connection, plans, apply, f.log);
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function twoCounterparties(): Promise<{ partnerId: number; a: number; b: number }> {
    const a = await kit.bare('A');
    const b = await kit.managed('B');
    await kit.sql(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, CURRENT_DATE)`,
        [a.partnerId, b],
    );
    await kit.contract(a.counterpartyId, { creditLimit: null }, true);
    await kit.contract(b, { creditLimit: null }, true);
    await turnover(await erpOf(a.counterpartyId), 6_000_000, 3);
    await turnover(await erpOf(b), 3_000_000, 3);
    return { partnerId: a.partnerId, a: a.counterpartyId, b };
}

describe('initial limits apply', () => {
    it('writes contracts, partner figures and one journal row, publishes each contract once', async () => {
        const { partnerId } = await twoCounterparties();
        const [result] = await service.apply(f.ctx, [partnerId]);

        expect(result).toMatchObject({ status: 'applied', limitTo: '33000.00', termDaysTo: 3 });
        expect(result.counterparties.map(c => c.limitTo)).toEqual(['22000.00', '11000.00']);
        expect(await contracts()).toMatchObject([
            {
                creditLimit: '22000.00',
                debtDaysLimit: 3,
                version: 1,
                creditChangeVersion: 1,
                intendedCreditLimit: '22000.00',
                intendedDebtDaysLimit: 3,
                intendedVersion: 1,
            },
            { creditLimit: '11000.00', debtDaysLimit: 3, version: 1, intendedVersion: 1 },
        ]);
        expect(published).toHaveLength(2);
        expect(published.every(e => e instanceof ContractVersionedEvent)).toBe(true);
        expect(await kit.figures(partnerId)).toMatchObject({ creditTermDays: 3 });
        expect(Number((await kit.figures(partnerId)).creditLimitAmount)).toBe(33000);
        const rows = await kit.sql<{ reason: string; details: Record<string, unknown> }>(
            `SELECT reason, details FROM partner_structure_log WHERE operation = 'credit-change' AND "partnerIds" @> ARRAY[$1]::int[]`,
            [partnerId],
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].details).toMatchObject({
            creditLimitFrom: null,
            creditLimitTo: '33000.00',
            creditTermDaysFrom: null,
            creditTermDaysTo: 3,
        });
        const amendments = await kit.sql(
            `SELECT type, "beforeValues", "afterValues", reason FROM contract_amendment ORDER BY id`,
        );
        expect(amendments).toHaveLength(2);
        expect(amendments[0]).toMatchObject({
            type: 'limit-change',
            reason: 'Initial credit limit',
            afterValues: { creditLimit: '22000.00', debtDaysLimit: 3 },
        });
    });

    it('takes the term from the payment cycle, asking for it once and before any lock', async () => {
        const { partnerId, a } = await twoCounterparties();
        const erpA = await erpOf(a);
        let asked = 0;
        const [result] = await service.apply(f.ctx, [partnerId], {
            paymentCycles: async ids => {
                asked += 1;
                return new Map(ids.filter(id => id === erpA).map(id => [id, 4]));
            },
        });
        expect(asked).toBe(1);
        expect(result.counterparties.map(c => c.termDaysTo)).toEqual([4, 3]);
        expect(result.termDaysTo).toBe(4);
    });

    it('does nothing on a second run', async () => {
        const { partnerId } = await twoCounterparties();
        await service.apply(f.ctx, [partnerId]);
        published.length = 0;
        const [second] = await service.apply(f.ctx, [partnerId]);
        expect(second).toMatchObject({ status: 'skipped', reason: 'not a candidate any more' });
        expect(published).toHaveLength(0);
        expect(await kit.sql(`SELECT 1 FROM contract_amendment`)).toHaveLength(2);
    });

    it('applies exactly once when two runs race on the same partner', async () => {
        const { partnerId } = await twoCounterparties();
        const results = await Promise.all([
            service.apply(f.ctx, [partnerId]),
            service.apply(f.ctx, [partnerId]),
        ]);
        expect(
            results
                .flat()
                .map(r => r.status)
                .sort(),
        ).toEqual(['applied', 'skipped']);
        expect(published).toHaveLength(2);
        expect(await kit.sql(`SELECT 1 FROM contract_amendment`)).toHaveLength(2);
    });

    it('rolls the whole partner back when one contract write fails', async () => {
        const { partnerId } = await twoCounterparties();
        failOnAmendment = 2;
        await expect(service.apply(f.ctx, [partnerId])).rejects.toThrow('amendment write failed');
        expect(await contracts()).toMatchObject([
            { creditLimit: null, version: 0, intendedVersion: null },
            { creditLimit: null, version: 0, intendedVersion: null },
        ]);
        expect(await kit.figures(partnerId)).toEqual({
            creditLimitAmount: null,
            creditTermDays: null,
        });
        expect(
            await kit.sql(`SELECT 1 FROM partner_structure_log WHERE operation = 'credit-change'`),
        ).toHaveLength(0);
    });

    it('leaves manual, no-history and no-contract counterparties alone', async () => {
        const big = await kit.bare('Big');
        await kit.contract(big.counterpartyId, { creditLimit: null }, true);
        await turnover(await erpOf(big.counterpartyId), 150_000_000, 5);
        const quiet = await kit.bare('Quiet');
        await kit.contract(quiet.counterpartyId, { creditLimit: null }, true);
        const bare = await kit.bare('Bare');
        await turnover(await erpOf(bare.counterpartyId), 600_000, 3);
        const results = await service.apply(f.ctx, [
            big.partnerId,
            quiet.partnerId,
            bare.partnerId,
        ]);
        expect(results.map(r => r.status)).toEqual(['skipped', 'skipped', 'skipped']);
        expect(await contracts()).toMatchObject([
            { creditLimit: null, version: 0 },
            { creditLimit: null, version: 0 },
        ]);
        expect(published).toHaveLength(0);
    });

    it('applies only inside the chosen group', async () => {
        const { partnerId, a } = await twoCounterparties();
        await kit.sql(
            `INSERT INTO counterparty_group_erp ("erpId", "name") VALUES ('group-x', 'x')`,
        );
        await kit.sql('UPDATE counterparty SET "erpGroupLabel" = $2 WHERE id = $1', [a, 'group-x']);
        const [result] = await service.apply(f.ctx, [partnerId], { groupErpIds: ['group-x'] });
        expect(result.counterparties.map(c => c.counterpartyId)).toEqual([a]);
        const [skipped] = await service.apply(f.ctx, [partnerId], { groupErpIds: ['group-none'] });
        expect(skipped.status).toBe('skipped');
    });

    it('writes a before and an after list with the same columns that differ in the stored figures', async () => {
        const { partnerId } = await twoCounterparties();
        const plan = await plans.plan(f.ctx, { partnerIds: [partnerId] });
        const before = await reports.tsv(f.ctx, plan);
        await service.apply(f.ctx, [partnerId]);
        const after = await reports.tsv(f.ctx, plan);
        const [headB, ...rowsB] = before
            .trim()
            .split('\n')
            .map(l => l.split('\t'));
        const [headA, ...rowsA] = after
            .trim()
            .split('\n')
            .map(l => l.split('\t'));
        expect(headA).toEqual(headB);
        expect(rowsA).toHaveLength(rowsB.length);
        const limit = headB.indexOf('limit');
        const proposed = headB.indexOf('proposedLimitRub');
        expect(rowsB.map(r => r[proposed])).toEqual(rowsA.map(r => r[proposed]));
        expect(rowsB.map(r => r[limit])).not.toEqual(rowsA.map(r => r[limit]));
        expect(rowsA[0][headA.indexOf('partnerLimit')]).not.toBe('');
        const [rh, ...rr] = (await reports.resultTsv(f.ctx, plan))
            .trim()
            .split('\n')
            .map(l => l.split('\t'));
        expect(rr).toHaveLength(rowsA.length);
        expect(
            rr.every(r => r[rh.indexOf('limitAfter')] !== '' && r[rh.indexOf('daysAfter')] !== ''),
        ).toBe(true);
        expect(rr[0][rh.indexOf('rule')]).toContain('auto');
    });
});
