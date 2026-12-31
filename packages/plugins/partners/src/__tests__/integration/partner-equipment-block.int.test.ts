import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    ContractConsumptionPort,
    ContractEquipmentBlockService,
} from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerCreditStateService } from '../../credit-change/partner-credit-state.service';
import { creditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: an equipment contract is its own block and never enters the goods pool or term.
let f: PartnerFixture;
let blocks: ContractEquipmentBlockService;
const requests: Array<{ counterpartyErpId: string; contractErpId: string | null }> = [];
const { sql, contract, bare } = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_equipment_block');
    const port = new ContractConsumptionPort();
    port.register({
        fetch: async (_ctx, asked) => {
            requests.push(...asked);
            return new Map(
                asked.map(r => [r.key, [{ currency: 'RUB', quantity: '1', amount: '2500.00' }]]),
            );
        },
    });
    blocks = new ContractEquipmentBlockService(f.connection, port);
});
beforeEach(async () => {
    await f.reset();
    requests.length = 0;
    await sql(
        `INSERT INTO contract_type_setting (uuid, code, "nonCredit") VALUES (gen_random_uuid(), 'loan-equipment', true)
         ON CONFLICT (code) DO NOTHING`,
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner credit state with an equipment contract', () => {
    it('keeps the goods pool and term and shows the written-off block apart', async () => {
        const p = await bare('Equipped');
        await contract(p.counterpartyId, { creditLimit: '800', debtDaysLimit: 30 }, true);
        await contract(p.counterpartyId, {
            contractType: 'loan-equipment',
            creditLimit: '50000',
            debtDaysLimit: 1825,
            currency: 'RUB',
            brandManufacturerId: 'brand-1',
            equipmentValueMinor: '1000000',
            equipmentWriteOffPercent: '10.00',
            validFrom: '2020-01-01',
            validTo: '2999-01-01',
        });
        const { state } = await new PartnerCreditStateService(f.connection).load(
            f.ctx,
            p.partnerId,
        );
        expect(state.poolsMinor).toBe(80_000);
        expect(state.maxCounterpartyDays).toBe(30);
        const result = await blocks.forCounterparties(f.ctx, [String(p.counterpartyId)]);
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
            valueMinor: '1000000',
            state: 'OK',
            turnoverMinor: '250000',
            writtenOffMinor: '25000',
            remainingMinor: '975000',
            shortfallMinor: null,
        });
        expect(requests[0].contractErpId).toBeNull();
    });

    it('lists no block for a counterparty with goods contracts only', async () => {
        const p = await bare('Goods only');
        await contract(p.counterpartyId, { creditLimit: '800' }, true);
        expect(await blocks.forCounterparties(f.ctx, [String(p.counterpartyId)])).toEqual([]);
        expect(requests).toEqual([]);
    });
});
