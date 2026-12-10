import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';
import { ContractLimitStateService } from '@mivend/plugin-partners';
import { dropTestSchema } from 'shared';

import { ContractLimitContextService } from '../../contract-limit/contract-limit-context.service';
import { TRUNCATE, ctx, seedCustomer, startHarness } from './contract-limit-harness';
import type { LimitHarness } from './contract-limit-harness';

// Real Postgres reads the contracts; the scope check of the contract service is stubbed with the same two outcomes the real one has.
let h: LimitHarness;
let ids: { counterpartyId: number; main: number; second: number };
let service: ContractLimitContextService;
const actor = { visible: true, writable: true };
const seriesCalls: Array<[string, string]> = [];

beforeAll(async () => {
    h = await startHarness('external_contract_limit_context');
    const edits = {
        findVisible: async (_c: unknown, id: string) =>
            actor.visible
                ? ((await h.dataSource.query(`SELECT * FROM contract WHERE id = $1`, [id]))[0] ??
                  null)
                : null,
        writableCounterparty: async (_c: unknown, id: string) => {
            if (!actor.writable) throw new ForbiddenError();
            return { id: Number(id), erpId: 'cp-1', mainContractId: 'ct-main' };
        },
    };
    const picture = {
        withMetrics: async () => ({
            quality: {
                currentDebt: 600,
                overdueAmount: 0,
                overdueCount: 0,
                oldestOverdueDays: 0,
                turnover12m: 9000,
                averageCheck: 300,
                onTimePaymentShare: null,
                averagePaymentDelayDays: null,
            },
            metrics: {
                currency: 'RUB',
                salesLast30DaysMinor: 0,
                salesPrev30DaysMinor: 0,
                saleDocumentsLast12Months: 30,
            },
        }),
    };
    service = new ContractLimitContextService(
        edits as never,
        new ContractLimitStateService(h.connection),
        picture as never,
        { sumUnconfirmedRubles: async () => 150 } as never,
        {
            forCounterparty: async (_c: unknown, erpId: string, currency: string) => {
                seriesCalls.push([erpId, currency]);
                return [{ month: '2026-12-01', amount: '10.00', orderCount: null }];
            },
        } as never,
    );
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCustomer(h.dataSource);
    actor.visible = true;
    actor.writable = true;
    seriesCalls.length = 0;
});

describe('limit change context', () => {
    it('relates debt and open deferred orders to the total limit of the active contracts', async () => {
        const r = await service.forContract(ctx, String(ids.main));
        expect(r).toMatchObject({ currentLimit: 1500, limitUsedPercent: 50, currentDebt: 600 });
    });

    it('asks the series for the counterparty of the contract in the contract currency only after the scope checks', async () => {
        const r = await service.forContract(ctx, String(ids.main));
        expect(r.turnoverSeries).toEqual([{ month: '2026-12-01', amount: 10, orderCount: null }]);
        expect(seriesCalls).toEqual([['cp-1', 'RUB']]);
        actor.writable = false;
        seriesCalls.length = 0;
        await expect(service.forContract(ctx, String(ids.main))).rejects.toThrow(ForbiddenError);
        expect(seriesCalls).toEqual([]);
    });

    it('leaves the usage null for a client without a limit', async () => {
        await h.dataSource.query(`UPDATE contract SET "creditLimit" = NULL`);
        const r = await service.forContract(ctx, String(ids.main));
        expect(r.currentLimit).toBeNull();
        expect(r.limitUsedPercent).toBeNull();
    });

    it('counts only active contracts of the client', async () => {
        await h.dataSource.query(`UPDATE contract SET "isActive" = false WHERE id = $1`, [
            ids.second,
        ]);
        expect((await service.forContract(ctx, String(ids.main))).currentLimit).toBe(1000);
    });

    it('answers not found for a contract out of reach and refuses a client that is not writable', async () => {
        actor.visible = false;
        await expect(service.forContract(ctx, String(ids.main))).rejects.toThrow(UserInputError);
        actor.visible = true;
        actor.writable = false;
        await expect(service.forContract(ctx, String(ids.main))).rejects.toThrow(ForbiddenError);
        await expect(service.forContract(ctx, '999999')).rejects.toThrow();
    });
});
