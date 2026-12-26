import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ContractAmendmentService, ContractVersionedEvent } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { ContractLimitReconcileService } from '../../limit-reconcile/contract-limit-reconcile.service';
import { creditKit, type CreditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: mivend's intended limit and term win over what the ERP echoed; the partner rises to cover its counterparties.
let f: PartnerFixture;
let kit: CreditKit;
let published: unknown[];
let failAmendment: boolean;
let service: ContractLimitReconcileService;

const contractRow = async (id: number): Promise<Record<string, unknown>> =>
    (
        await kit.sql(
            `SELECT "creditLimit", "debtDaysLimit", version, "creditChangeVersion" FROM contract WHERE id = $1`,
            [id],
        )
    )[0];
const logs = (): Promise<Array<Record<string, unknown>>> =>
    kit.sql(`SELECT * FROM contract_limit_reconcile_log ORDER BY id`);

// A contract whose intended pair is 800 / 7 days and whose echo said otherwise.
async function diverged(over: Record<string, unknown> = {}): Promise<number> {
    const { counterpartyId } = await kit.bare(`C${Math.random()}`);
    await kit.contract(counterpartyId, { creditLimit: '500', debtDaysLimit: 20 }, true);
    const [{ id }] = await kit.sql<{ id: number }>(
        'SELECT id FROM contract WHERE "counterpartyId" = $1',
        [String(counterpartyId)],
    );
    const values = {
        intendedCreditLimit: '800.00',
        intendedDebtDaysLimit: 7,
        intendedVersion: 3,
        creditChangeVersion: null,
        ...over,
    };
    await kit.sql(
        `UPDATE contract SET "intendedCreditLimit" = $2, "intendedDebtDaysLimit" = $3, "intendedVersion" = $4, "creditChangeVersion" = $5 WHERE id = $1`,
        [
            id,
            values.intendedCreditLimit,
            values.intendedDebtDaysLimit,
            values.intendedVersion,
            values.creditChangeVersion,
        ],
    );
    return id;
}

beforeAll(async () => {
    f = await createPartnerFixture('partners_limit_reconcile');
    kit = creditKit(() => f);
});
beforeEach(async () => {
    await f.reset();
    published = [];
    failAmendment = false;
    const real = new ContractAmendmentService(f.connection, f.numbering);
    const amendments = {
        append: async (...args: Parameters<ContractAmendmentService['append']>) => {
            if (failAmendment) throw new Error('amendment write failed');
            return real.append(...args);
        },
    } as unknown as ContractAmendmentService;
    service = new ContractLimitReconcileService(
        f.connection,
        amendments,
        { publish: (e: unknown) => published.push(e) } as never,
        f.log,
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('restoring the intended limit and term', () => {
    it('writes the intended pair back, bumps the version, journals it and publishes once', async () => {
        const id = await diverged();
        const report = await service.run(f.ctx, { live: true });
        expect(report.contracts).toMatchObject([
            {
                contractId: id,
                observedLimit: '500',
                observedDebtDays: 20,
                restoredLimit: '800.00',
                restoredDebtDays: 7,
            },
        ]);
        expect(await contractRow(id)).toMatchObject({
            creditLimit: '800.00',
            debtDaysLimit: 7,
            version: 1,
            creditChangeVersion: 1,
        });
        expect(published).toHaveLength(1);
        expect(published[0]).toBeInstanceOf(ContractVersionedEvent);
        expect(await logs()).toMatchObject([
            {
                contractId: id,
                intendedVersion: 3,
                observedLimit: '500',
                observedDebtDays: 20,
                sentVersion: 1,
            },
        ]);
        const amendments = await kit.sql(
            `SELECT type, "beforeValues", "afterValues" FROM contract_amendment`,
        );
        expect(amendments).toMatchObject([
            {
                type: 'limit-change',
                beforeValues: { creditLimit: '500', debtDaysLimit: 20 },
                afterValues: { creditLimit: '800.00', debtDaysLimit: 7 },
            },
        ]);
    });

    it('reports without writing in a dry run', async () => {
        const id = await diverged();
        const report = await service.run(f.ctx, { live: false });
        expect(report.contracts).toHaveLength(1);
        expect(await contractRow(id)).toMatchObject({ creditLimit: '500', version: 0 });
        expect(published).toHaveLength(0);
        expect(await logs()).toHaveLength(0);
    });

    it('treats a null intended side as no intent and equal numbers as no divergence', async () => {
        const days = await diverged({ intendedCreditLimit: null });
        await kit.sql(`UPDATE contract SET "debtDaysLimit" = 7 WHERE id = $1`, [days]);
        const same = await diverged();
        await kit.sql(
            `UPDATE contract SET "creditLimit" = '800', "debtDaysLimit" = 7 WHERE id = $1`,
            [same],
        );
        const only = await diverged({ intendedCreditLimit: null });
        const report = await service.run(f.ctx, { live: true });
        expect(report.contracts.map(c => c.contractId)).toEqual([only]);
        expect(await contractRow(only)).toMatchObject({ creditLimit: '500', debtDaysLimit: 7 });
    });

    it('skips a contract waiting for its own echo, an inactive one and one without an intended version', async () => {
        await diverged({ creditChangeVersion: 4 });
        const inactive = await diverged();
        await kit.sql(`UPDATE contract SET "isActive" = false WHERE id = $1`, [inactive]);
        await diverged({ intendedVersion: null });
        const report = await service.run(f.ctx, { live: true });
        expect(report.contracts).toHaveLength(0);
        expect(published).toHaveLength(0);
    });

    it('does not repeat the same observed values within ten minutes, but does for a new echo', async () => {
        const id = await diverged();
        await service.run(f.ctx, { live: true });
        await kit.sql(
            `UPDATE contract SET "creditLimit" = '500', "debtDaysLimit" = 20, "creditChangeVersion" = NULL WHERE id = $1`,
            [id],
        );
        expect((await service.run(f.ctx, { live: true })).contracts).toHaveLength(0);
        await kit.sql(
            `UPDATE contract SET "creditLimit" = '999', "creditChangeVersion" = NULL WHERE id = $1`,
            [id],
        );
        expect((await service.run(f.ctx, { live: true })).contracts).toHaveLength(1);
        expect(await logs()).toHaveLength(2);
    });

    it('stops at the cap and says so', async () => {
        await diverged();
        await diverged();
        const report = await service.run(f.ctx, { live: true, maxPerRun: 1 });
        expect(report.contracts).toHaveLength(1);
        expect(report.capped).toBe(true);
        expect((await service.run(f.ctx, { live: true, maxPerRun: 1 })).contracts).toHaveLength(1);
    });

    it('restores exactly once when two runs race', async () => {
        const id = await diverged();
        await Promise.all([service.run(f.ctx, { live: true }), service.run(f.ctx, { live: true })]);
        expect(await contractRow(id)).toMatchObject({ version: 1 });
        expect(published).toHaveLength(1);
        expect(await logs()).toHaveLength(1);
    });

    it('leaves the contract as it was when a write fails', async () => {
        const id = await diverged();
        failAmendment = true;
        await expect(service.run(f.ctx, { live: true })).rejects.toThrow('amendment write failed');
        expect(await contractRow(id)).toMatchObject({
            creditLimit: '500',
            version: 0,
            creditChangeVersion: null,
        });
        expect(await logs()).toHaveLength(0);
    });
});

describe('a partner below its counterparties', () => {
    it('is raised to the sum and the longest term, never lowered, and a partner without figures is left', async () => {
        const a = await kit.bare('A');
        const bId = await kit.managed('B');
        await kit.sql(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES ($1, $2, CURRENT_DATE)`,
            [a.partnerId, bId],
        );
        await kit.contract(a.counterpartyId, { creditLimit: '2000', debtDaysLimit: 5 }, true);
        await kit.contract(bId, { creditLimit: '1000.50', debtDaysLimit: 9 }, true);
        await kit.sql(
            `UPDATE partner SET "creditLimitAmount" = 1000, "creditTermDays" = 3 WHERE id = $1`,
            [a.partnerId],
        );
        const high = await kit.bare('High');
        await kit.contract(high.counterpartyId, { creditLimit: '10' }, true);
        await kit.sql(
            `UPDATE partner SET "creditLimitAmount" = 90000, "creditTermDays" = 30 WHERE id = $1`,
            [high.partnerId],
        );
        const empty = await kit.bare('Empty');
        await kit.contract(empty.counterpartyId, { creditLimit: '700' }, true);
        await kit.sql(
            `UPDATE partner SET "creditLimitAmount" = NULL, "creditTermDays" = NULL WHERE id = $1`,
            [empty.partnerId],
        );

        const report = await service.run(f.ctx, { live: true });
        expect(report.partners).toMatchObject([
            {
                partnerId: a.partnerId,
                limitFrom: '1000.00',
                limitTo: '3000.50',
                termDaysFrom: 3,
                termDaysTo: 9,
            },
        ]);
        expect(Number((await kit.figures(a.partnerId)).creditLimitAmount)).toBe(3000.5);
        expect(await kit.figures(a.partnerId)).toMatchObject({ creditTermDays: 9 });
        expect(Number((await kit.figures(high.partnerId)).creditLimitAmount)).toBe(90000);
        expect(await kit.figures(empty.partnerId)).toEqual({
            creditLimitAmount: null,
            creditTermDays: null,
        });
        const rows = await kit.sql(
            `SELECT details FROM partner_structure_log WHERE operation = 'credit-change' AND "partnerIds" @> ARRAY[$1]::int[]`,
            [a.partnerId],
        );
        expect(rows).toHaveLength(1);
        expect((await service.run(f.ctx, { live: true })).partners).toHaveLength(0);
    });
});
