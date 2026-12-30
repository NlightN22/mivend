import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema, testRequestContext } from 'shared';

import { ContractAutoRenewService } from '../../contract-auto-renew.service';
import { TestContract, TestContractAmendment } from './contract-table.fixture';
import { baseInput, createHarness, type Harness } from './contract-amendment.harness';

const ctx = testRequestContext;
const IN_WINDOW = '2026-12-10';
let h: Harness;
let service: ContractAutoRenewService;
let id: number;

const sql = (query: string): Promise<unknown> => h.dataSource.query(query);
const row = (): Promise<TestContract> =>
    h.dataSource.getRepository(TestContract).findOneByOrFail({ id });
const amendments = (): Promise<TestContractAmendment[]> =>
    h.dataSource.getRepository(TestContractAmendment).find();

beforeAll(async () => {
    h = await createHarness('contract_auto_renew');
    await sql(`CREATE TABLE counterparty (id int PRIMARY KEY, "isActive" boolean DEFAULT true)`);
    await sql(`CREATE TABLE partner (id int PRIMARY KEY, status varchar)`);
    await sql(
        `CREATE TABLE partner_counterparty ("counterpartyId" int, "partnerId" int, "validTo" date)`,
    );
    service = new ContractAutoRenewService(h.connection, h.renewal);
});

beforeEach(async () => {
    await sql(
        'TRUNCATE contract, contract_amendment, counterparty, partner, partner_counterparty RESTART IDENTITY',
    );
    await sql(`INSERT INTO counterparty (id) VALUES (7)`);
    await sql(`INSERT INTO partner VALUES (1, 'active')`);
    await sql(`INSERT INTO partner_counterparty VALUES (7, 1, NULL)`);
    h.flags.visible = true;
    h.flags.writable = true;
    id = Number((await h.edits.create(ctx, baseInput)).id);
    await sql(`UPDATE contract SET "autoRenewal" = true, "renewalNoticeDays" = 30`);
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

describe('automatic renewal', () => {
    it('extends one term once, with an amendment, and does nothing on the second pass', async () => {
        await expect(service.run(ctx, IN_WINDOW)).resolves.toMatchObject({ renewed: 1 });
        expect(await row()).toMatchObject({ validTo: '2027-12-31', version: 2 });
        const [amendment] = await amendments();
        expect(amendment).toMatchObject({
            type: 'extension',
            effectiveFrom: '2027-01-01',
            createdByAdministratorId: null,
        });
        await expect(service.run(ctx, IN_WINDOW)).resolves.toMatchObject({ renewed: 0 });
        expect(await amendments()).toHaveLength(1);
    });

    it('waits for the refusal notice date and ignores a contract that does not renew', async () => {
        await expect(service.run(ctx, '2026-12-01')).resolves.toMatchObject({ renewed: 0 });
        await sql(`UPDATE contract SET "autoRenewal" = false`);
        await expect(service.run(ctx, IN_WINDOW)).resolves.toMatchObject({ renewed: 0 });
        expect((await row()).validTo).toBe('2026-12-31');
    });

    it.each([
        ['a partner that is not active', `UPDATE partner SET status = 'inactive'`],
        ['a blocked counterparty', `UPDATE counterparty SET "isActive" = false`],
    ])('holds the contract of %s', async (_name, change) => {
        await sql(change);
        await expect(service.run(ctx, IN_WINDOW)).resolves.toMatchObject({ renewed: 0, held: 1 });
        expect(await row()).toMatchObject({ validTo: '2026-12-31', version: 1 });
        expect(await amendments()).toHaveLength(0);
    });

    it('leaves an ended renewing contract to staff', async () => {
        await expect(service.run(ctx, '2027-01-05')).resolves.toMatchObject({ renewed: 0 });
    });
});
