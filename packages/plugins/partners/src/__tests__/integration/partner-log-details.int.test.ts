import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerCreditApplyService } from '../../credit-change/partner-credit-apply.service';
import { PartnerCreditLevelsService } from '../../credit-change/partner-credit-levels.service';
import { PartnerCreditStateService } from '../../credit-change/partner-credit-state.service';
import { PartnerCreditChangeRequest } from '../../entities/partner-credit-change-request.entity';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';
import { setOwner } from './partner-owner-kit';

// Real Postgres: a credit change and a manager change each leave one log entry with their figures, in the same transaction.
let f: PartnerFixture;
let approvals: PartnerCreditApplyService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_log_details');
    approvals = new PartnerCreditApplyService(
        f.connection,
        new PartnerCreditStateService(f.connection),
        f.log,
        new PartnerCreditLevelsService(f.connection, {} as never),
        {} as never,
    );
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> =>
    f.dataSource.query(text, params);

async function partner(owner: string | null = null): Promise<number> {
    const cp = await f.counterparty(`P${Math.random()}`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(cp),
        responsibleAdministratorId: '1',
    });
    await setOwner(f.dataSource, created.id, owner);
    return Number(created.id);
}

const entries = (partnerId: number, operation: string) =>
    f.log.list(f.ctx, partnerId, {}).then(r => r.items.filter(i => i.operation === operation));

describe('credit change entry', () => {
    async function submitted(partnerId: number): Promise<number> {
        await sql(
            `UPDATE partner SET "creditLimitAmount" = 900, "creditTermDays" = 30 WHERE id = $1`,
            [partnerId],
        );
        const row = await f.dataSource.getRepository(PartnerCreditChangeRequest).save(
            new PartnerCreditChangeRequest({
                number: `R-${partnerId}`,
                partnerId,
                status: 'submitted',
                initiatorErpId: 'erp-1',
                version: 1,
                payload: {
                    currentAmount: '900.00',
                    currentTermDays: 30,
                    requestedAmount: '1200.00',
                    requestedTermDays: 45,
                },
            } as never),
        );
        return Number(row.id);
    }

    it('writes one entry with old and new figures, and a repeated application adds none', async () => {
        const p = await partner();
        const requestId = await submitted(p);
        const decision = { requestId, version: 1, outcome: 'approved', comment: null } as const;
        await approvals.applyDecision(f.ctx, decision);
        await approvals.applyDecision(f.ctx, decision);
        const rows = await entries(p, 'credit-change');
        expect(rows).toHaveLength(1);
        expect(rows[0].details).toEqual({
            creditLimitFrom: '900.00',
            creditLimitTo: '1200.00',
            creditTermDaysFrom: 30,
            creditTermDaysTo: 45,
        });
    });

    it('leaves no entry when the request is rejected', async () => {
        const p = await partner();
        const requestId = await submitted(p);
        await approvals.applyDecision(f.ctx, {
            requestId,
            version: 1,
            outcome: 'rejected',
            comment: null,
        });
        expect(await entries(p, 'credit-change')).toHaveLength(0);
    });
});

describe('manager change entry', () => {
    it('writes one entry naming the old and new manager, and an unchanged repeat adds none', async () => {
        const p = await partner('4');
        await f.owners.change(f.ctx, p, '5', null);
        await expect(f.owners.change(f.ctx, p, '5', null)).rejects.toBeDefined();
        const rows = await entries(p, 'owner-change');
        expect(rows).toHaveLength(1);
        expect(rows[0].details).toEqual({
            ownerFromAdministratorId: '4',
            ownerToAdministratorId: '5',
        });
    });

    it('rolls back with the change: no entry and no new assignment', async () => {
        const p = await partner('4');
        await expect(
            f.connection.withTransaction(f.ctx, async tx => {
                await f.owners.change(tx, p, '5', null);
                throw new Error('abort');
            }),
        ).rejects.toThrow('abort');
        expect(await entries(p, 'owner-change')).toHaveLength(0);
        const [{ n }] = await sql<{ n: string }>(
            `SELECT count(*) AS n FROM partner_owner_assignment WHERE "partnerId" = $1`,
            [p],
        );
        expect(Number(n)).toBe(1);
    });
});
