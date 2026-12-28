import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { dropTestSchema } from 'shared';
import type { CounterpartyFinanceBatch } from '@mivend/plugin-settlement';

import { PartnerFinanceService } from '../../partner-finance.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres for partner, link, scope and counterparty rows; the ledger read is a double (its own int test covers the SQL).
let f: PartnerFixture;
let service: PartnerFinanceService;
let asked: string[][];
let ledger: CounterpartyFinanceBatch;

beforeAll(async () => {
    f = await createPartnerFixture('partners_finance');
    const finance = {
        read: async (_ctx: unknown, ids: string[]): Promise<CounterpartyFinanceBatch> => {
            asked.push(ids);
            return {
                rows: ledger.rows.filter(r => ids.includes(r.counterpartyId)),
                aging: ledger.aging,
            };
        },
        exchangeAsOf: async (): Promise<Date | null> => null,
    };
    service = new PartnerFinanceService(f.connection, f.read, finance as never);
});
beforeEach(async () => {
    await f.reset();
    asked = [];
    ledger = { rows: [], aging: [] };
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const ctx = (): RequestContext =>
    ({ ...f.ctx, channel: { defaultCurrencyCode: 'RUB' } }) as unknown as RequestContext;

const row = (
    id: number,
    figures: Array<[string, number]>,
): CounterpartyFinanceBatch['rows'][number] => ({
    counterpartyId: String(id),
    dataAt: new Date('2026-12-10T00:00:00Z'),
    figures: figures.map(([currency, balanceMinor]) => ({
        currency,
        balanceMinor,
        overdueMinor: 0,
    })),
});

async function partnerWith(extra: number): Promise<{ id: number; counterparties: number[] }> {
    const own = await f.counterparty('own');
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name: 'P',
        responsibleAdministratorId: '1',
    });
    const counterparties = [own];
    for (let i = 0; i < extra; i++) {
        const more = await f.counterparty(`more ${i}`);
        await f.links.link(f.ctx, Number(created.id), more);
        counterparties.push(more);
    }
    return { id: Number(created.id), counterparties };
}

describe('PartnerFinanceService on real Postgres', () => {
    it('reads all open counterparties in one batch and sums two currencies apart', async () => {
        const p = await partnerWith(1);
        ledger.rows = [
            row(p.counterparties[0], [
                ['RUB', 10000],
                ['USD', 500],
            ]),
            row(p.counterparties[1], [['RUB', 5000]]),
        ];
        const out = await service.read(ctx(), p.id);
        expect(asked).toHaveLength(1);
        expect(out?.counterpartiesVisible).toBe(2);
        expect(out?.currencies.map(c => [c.currency, c.debtMinor])).toEqual([
            ['RUB', 15000],
            ['USD', 500],
        ]);
        expect(out?.usedMinor).toBe(15000);
    });

    it('never asks for or counts a hidden counterparty', async () => {
        const p = await partnerWith(1);
        ledger.rows = [
            row(p.counterparties[0], [['RUB', 100]]),
            row(p.counterparties[1], [['RUB', 99999]]),
        ];
        f.state.hiddenCounterparties = [p.counterparties[1]];
        const out = await service.read(ctx(), p.id);
        expect(asked[0]).toEqual([String(p.counterparties[0])]);
        expect(out?.counterparties.map(c => c.counterpartyId)).toEqual([
            String(p.counterparties[0]),
        ]);
        expect(out?.usedMinor).toBe(100);
    });

    it("never reads another partner's counterparties", async () => {
        const a = await partnerWith(0);
        const b = await partnerWith(0);
        ledger.rows = [
            row(a.counterparties[0], [['RUB', 1]]),
            row(b.counterparties[0], [['RUB', 777]]),
        ];
        const out = await service.read(ctx(), a.id);
        expect(asked[0]).toEqual([String(a.counterparties[0])]);
        expect(out?.usedMinor).toBe(1);
    });

    it('answers null for a partner outside the reporting scope', async () => {
        const p = await partnerWith(0);
        f.state.scope = { kind: 'department', administratorId: 5, teamManagerIds: [] };
        expect(await service.read(ctx(), p.id)).toBeNull();
        expect(asked).toHaveLength(0);
    });

    it('follows the reporting hierarchy: an owner in the subtree is visible', async () => {
        const p = await partnerWith(0);
        f.state.scope = { kind: 'department', administratorId: 5, teamManagerIds: ['1'] };
        expect(await service.read(ctx(), p.id)).not.toBeNull();
    });
});
