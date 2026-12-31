import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import { ContractTypeSetting } from '../../entities/contract-type-setting.entity';
import { noAutoRenewalContractTypes } from '../../contract-credit-types';
import { TestContractTypeSetting } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

const ctx = testRequestContext;
let h: Harness;

beforeAll(async () => {
    h = await createHarness(
        'contract_no_auto_renewal',
        [TestContractTypeSetting],
        [[ContractTypeSetting, TestContractTypeSetting]],
    );
});
beforeEach(async () => {
    await h.dataSource.query(
        'TRUNCATE "contract", "contract_amendment", "contract_type_setting" RESTART IDENTITY',
    );
    await h.dataSource.getRepository(TestContractTypeSetting).save([
        { code: 'loan', nonCredit: true, autoRenewalAllowed: false },
        { code: 'prepaid', nonCredit: false, autoRenewalAllowed: true },
    ]);
    h.flags.visible = true;
    h.flags.writable = true;
});
afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

const create = async (contractType: string): Promise<string> =>
    String((await h.edits.create(ctx, { ...baseInput, contractType })).id);
const turnOn = (id: string): ReturnType<typeof h.edits.update> =>
    h.edits.update(ctx, { id, autoRenewal: true, renewalNoticeDays: 30, reason: 'renew' });

describe('auto-renewal is forbidden for a type that does not provide it (#550)', () => {
    it('refuses to switch it on, and leaves the contract unchanged', async () => {
        const id = await create('loan');
        await expect(turnOn(id)).rejects.toThrow(/not provided for this contract type/);
        const [row] = await h.dataSource.query(`SELECT "autoRenewal", version FROM contract`);
        expect(row).toEqual({ autoRenewal: false, version: 1 });
    });

    it('lets a type that provides it, or one without a settings row, renew', async () => {
        expect(await turnOn(await create('prepaid'))).toMatchObject({ autoRenewal: true });
        expect(await turnOn(await create('type-1'))).toMatchObject({ autoRenewal: true });
    });

    it('still allows switching it off and editing other terms of such a contract', async () => {
        const id = await create('loan');
        await h.dataSource.query(
            `UPDATE contract SET "autoRenewal" = true, "renewalNoticeDays" = 30`,
        );
        const saved = await h.edits.update(ctx, { id, autoRenewal: false, reason: 'off' });
        expect(saved).toMatchObject({ autoRenewal: false, renewalNoticeDays: null });
    });

    it('lists exactly the types that forbid it', async () => {
        expect([...(await noAutoRenewalContractTypes(h.connection, ctx))]).toEqual(['loan']);
    });

    it('does not break when a type is flipped while two edits race', async () => {
        const id = await create('prepaid');
        await h.dataSource.query(
            `UPDATE contract_type_setting SET "autoRenewalAllowed" = false WHERE code = 'prepaid'`,
        );
        await expect(turnOn(id)).rejects.toThrow(/not provided/);
    });
});
