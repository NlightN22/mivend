import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import type { ContractUpdateInput } from '../../contract-edit-validation';
import { Contract } from '../../entities/contract.entity';
import { ContractTypeSetting } from '../../entities/contract-type-setting.entity';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';
import { TestContractAmendment, TestContractTypeSetting } from './contract-table.fixture';

const ctx = testRequestContext;
const EQUIPMENT = { equipmentValueMinor: '1000000', equipmentWriteOffPercent: '12.5' };
let h: Harness;

beforeAll(async () => {
    h = await createHarness(
        'contract_equipment',
        [TestContractTypeSetting],
        [[ContractTypeSetting, TestContractTypeSetting]],
    );
});
beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE "contract", "contract_amendment", "contract_type_setting" RESTART IDENTITY',
    );
    await h.dataSource
        .getRepository(TestContractTypeSetting)
        .save({ code: 'loan', nonCredit: true });
    h.flags.visible = true;
    h.flags.writable = true;
});
afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

const create = (contractType: string): Promise<Contract> =>
    h.edits.create(ctx, { ...baseInput, contractType });
const update = (input: ContractUpdateInput): Promise<Contract> => h.edits.update(ctx, input);

describe('equipment terms of a contract', () => {
    it('sets them on a non-credit type with a brand, journals the change and clears them again', async () => {
        const created = await create('loan');
        const id = String(created.id);
        const on = await update({
            id,
            brandManufacturerId: 'brand-1',
            ...EQUIPMENT,
            reason: 'Equipment handed over',
        });
        expect(on).toMatchObject({
            equipmentValueMinor: '1000000',
            equipmentWriteOffPercent: '12.50',
            version: 2,
        });
        const [amendment] = await h.dataSource.getRepository(TestContractAmendment).find();
        expect(amendment.afterValues).toMatchObject({
            equipmentValueMinor: '1000000',
            equipmentWriteOffPercent: '12.50',
        });
        const off = await update({
            id,
            equipmentValueMinor: null,
            equipmentWriteOffPercent: null,
            reason: 'Returned',
        });
        expect(off).toMatchObject({ equipmentValueMinor: null, equipmentWriteOffPercent: null });
    });

    it('refuses them on a credit type, without a brand, or with an incomplete set, and changes nothing', async () => {
        const credit = await create('type-1');
        await expect(
            update({ id: String(credit.id), brandManufacturerId: 'b', ...EQUIPMENT, reason: 'x' }),
        ).rejects.toThrow(/non-credit/);
        const loan = await create('loan');
        const id = String(loan.id);
        await expect(update({ id, ...EQUIPMENT, reason: 'x' })).rejects.toThrow(/brand/);
        await expect(
            update({ id, brandManufacturerId: 'b', equipmentValueMinor: '5', reason: 'x' }),
        ).rejects.toThrow(/percent/);
        expect((await h.dataSource.getRepository(TestContractAmendment).find()).length).toBe(0);
        expect(
            (await h.dataSource.query('SELECT version FROM contract WHERE id = $1', [loan.id]))[0]
                .version,
        ).toBe(1);
    });

    it('needs the write scope and a reason like any term change', async () => {
        const loan = await create('loan');
        const id = String(loan.id);
        await expect(update({ id, brandManufacturerId: 'b', ...EQUIPMENT })).rejects.toThrow(
            /reason/,
        );
        h.flags.writable = false;
        await expect(
            update({ id, brandManufacturerId: 'b', ...EQUIPMENT, reason: 'x' }),
        ).rejects.toThrow();
    });
});
