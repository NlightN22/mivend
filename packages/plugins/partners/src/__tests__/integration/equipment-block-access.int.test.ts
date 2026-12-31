import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PERMISSIONS_METADATA_KEY, type RequestContext } from '@vendure/core';
import {
    ContractConsumptionPort,
    ContractEditService,
    ContractEquipmentBlockService,
    ContractEquipmentResolver,
} from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerEquipmentResolver } from '../../partner-equipment.resolver';
import { creditKit } from './credit-init-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the three equipment queries return money figures, so right, counterparty scope and partner scope each gate them.
let f: PartnerFixture;
let partnerQuery: PartnerEquipmentResolver;
let contractQuery: ContractEquipmentResolver;
const { sql, contract, bare } = creditKit(() => f);

const withRights = (rights: string[]): RequestContext =>
    Object.assign(Object.create(f.ctx), {
        userHasPermissions: (needed: string[]) => needed.every(r => rights.includes(r)),
    });
const ALL = ['ReadCounterpartyCredit', 'ReadPartners'];

beforeAll(async () => {
    f = await createPartnerFixture('partners_equipment_access');
    const port = new ContractConsumptionPort();
    port.register({
        fetch: async (_c, asked) =>
            new Map(
                asked.map(r => [r.key, [{ currency: 'RUB', quantity: '1', amount: '2500.00' }]]),
            ),
    });
    const blocks = new ContractEquipmentBlockService(f.connection, port);
    const edits = new ContractEditService(
        f.connection,
        f.counterpartyService,
        ...(Array(8).fill({}) as [never, never, never, never, never, never, never, never]),
    );
    partnerQuery = new PartnerEquipmentResolver(f.read, blocks, f.connection);
    contractQuery = new ContractEquipmentResolver(edits, blocks);
});
beforeEach(async () => {
    await f.reset();
    await sql(
        `INSERT INTO contract_type_setting (uuid, code, "nonCredit") VALUES (gen_random_uuid(), 'loan-equipment', true) ON CONFLICT (code) DO NOTHING`,
    );
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const EQUIPMENT = {
    contractType: 'loan-equipment',
    currency: 'RUB',
    brandManufacturerId: 'brand-1',
    equipmentValueMinor: '1000000',
    equipmentWriteOffPercent: '10.00',
    validFrom: '2020-01-01',
    validTo: '2999-01-01',
} as const;

async function seed(): Promise<{ counterpartyId: number; partnerId: number; contractId: string }> {
    const p = await bare('Equipped');
    await contract(p.counterpartyId, { creditLimit: '800' }, true);
    await contract(p.counterpartyId, { ...EQUIPMENT });
    const [row] = await sql<{ id: number }>(
        `SELECT id FROM contract WHERE "contractType" = 'loan-equipment'`,
    );
    return { ...p, contractId: String(row.id) };
}

describe('partnerEquipmentBlocks access', () => {
    it('returns the block within the partner scope and refuses a caller without the credit right', async () => {
        const s = await seed();
        const args = { partnerId: String(s.partnerId) };
        expect(await partnerQuery.partnerEquipmentBlocks(withRights(ALL), args)).toHaveLength(1);
        await expect(
            partnerQuery.partnerEquipmentBlocks(withRights(['ReadPartners']), args),
        ).rejects.toThrow();
    });

    it('returns nothing for a partner outside the caller scope', async () => {
        const s = await seed();
        f.state.scope = { kind: 'own', administratorId: 2 };
        expect(
            await partnerQuery.partnerEquipmentBlocks(withRights(ALL), {
                partnerId: String(s.partnerId),
            }),
        ).toEqual([]);
    });
});

describe('contract and counterparty equipment queries access', () => {
    it.each(['contractEquipmentBlock', 'counterpartyEquipmentBlocks'] as const)(
        '%s is gated by ReadCounterpartyCredit',
        name => {
            const handler = ContractEquipmentResolver.prototype[name];
            expect(Reflect.getMetadata(PERMISSIONS_METADATA_KEY, handler)).toEqual([
                'ReadCounterpartyCredit',
            ]);
        },
    );

    it('return the block of a visible counterparty and nothing for a credit-type contract', async () => {
        const s = await seed();
        const ctx = withRights(ALL);
        expect(
            await contractQuery.contractEquipmentBlock(ctx, { contractId: s.contractId }),
        ).toMatchObject({ valueMinor: '1000000', writtenOffMinor: '25000' });
        expect(
            await contractQuery.counterpartyEquipmentBlocks(ctx, {
                counterpartyId: String(s.counterpartyId),
            }),
        ).toHaveLength(1);
        const [goods] = await sql<{ id: number }>(
            `SELECT id FROM contract WHERE "contractType" = 'supply'`,
        );
        expect(
            await contractQuery.contractEquipmentBlock(ctx, { contractId: String(goods.id) }),
        ).toBeNull();
    });

    it('hide a counterparty outside the caller scope', async () => {
        const s = await seed();
        f.state.hiddenCounterparties = [s.counterpartyId];
        const ctx = withRights(ALL);
        expect(
            await contractQuery.contractEquipmentBlock(ctx, { contractId: s.contractId }),
        ).toBeNull();
        await expect(
            contractQuery.counterpartyEquipmentBlocks(ctx, {
                counterpartyId: String(s.counterpartyId),
            }),
        ).rejects.toThrow(/not found/);
    });
});
