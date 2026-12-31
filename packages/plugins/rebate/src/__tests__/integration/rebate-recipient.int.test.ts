import { assertRecipientInPartner } from '../../rebate-settlement-recipient';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
    withAggregateLock,
} from 'shared';

import { RebatePublicationService } from '../../rebate-publication.service';
import { programLockKey } from '../../rebate-program-error';
import { RebateRecipientReadService } from '../../rebate-recipient-read.service';
import { RebateRecipientService } from '../../rebate-recipient.service';
import { keepRecipient } from '../../rebate-recipient';
import { RebateSettlementPartsService } from '../../rebate-settlement-parts.service';
import { RebateSettlementOutboundService } from '../../rebate-settlement-outbound.service';

// Real Postgres: whom a bonus is credited to, and what keeps a program internal.
const { schema, extra } = testSchemaOptions('rebate_recipient');
const PARTNER = '11111111-1111-4111-8111-111111111111';
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROGRAM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PARTICIPATION = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SETTLEMENT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ctx = testRequestContext as never;

let db: DataSource;
let recipients: RebateRecipientService;
let publications: RebatePublicationService;
let reads: RebateRecipientReadService;
let outbound: RebateSettlementOutboundService;
let draft = true;

const connection = () => createTestConnection(db);
const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok',
        (e: { code?: string }) => e.code ?? String(e),
    );
const stored = async (table: string): Promise<number | null> =>
    (await db.query(`SELECT "recipientCounterpartyId" AS id FROM ${table}`))[0].id;
const keep = () => keepRecipient(connection(), ctx, 'rebate_agreement', AGREEMENT, PARTNER);
const leave = (counterparty: number) =>
    db.query(
        `UPDATE partner_counterparty SET "validTo" = current_date WHERE "counterpartyId" = $1`,
        [counterparty],
    );
const settle = () =>
    db.query(
        `INSERT INTO rebate_settlement (uuid, number, "agreementUuid", "programUuid", "periodFrom", "periodTo", "factBase",
            "ratePercent", "settledBefore", amount, "createdAt")
         VALUES ($1, '3', $2, $3, current_date - 10, current_date, 100, 2, 0, 2, now())`,
        [SETTLEMENT, PARTICIPATION, PROGRAM],
    );
const pick = (counterparty: number) =>
    recipients.setForParticipation(ctx, PROGRAM, PARTNER, counterparty);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    await db.query(`CREATE TABLE partner (id serial primary key, uuid uuid)`);
    await db.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
    );
    await db.query(
        `CREATE TABLE counterparty (id int primary key, "erpId" varchar, "shortName" varchar, "mainContractId" varchar)`,
    );
    await db.query(
        `CREATE TABLE contract (id serial primary key, "counterpartyId" varchar, "organizationId" varchar, "erpId" varchar,
            "isActive" boolean DEFAULT true, "autoRenewal" boolean DEFAULT false, "finishedOn" date, "validTo" date,
            currency varchar, "isCustomerContract" boolean DEFAULT true)`,
    );
    await db.query(
        `CREATE TABLE rebate_agreement_contract ("agreementUuid" uuid, "contractId" int)`,
    );
    await db.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, metric varchar, id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, currency varchar,
        "recipientCounterpartyId" int, "updatedAt" timestamp default now())`);
    await db.query(
        `CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, metric varchar default 'turnover', assortment jsonb, id serial primary key, uuid uuid, number varchar, currency varchar, status varchar, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`,
    );
    await db.query(`CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, status varchar default 'joined', id serial primary key, uuid uuid, "programUuid" uuid, "partnerUuid" uuid,
        "recipientCounterpartyId" int, "publishedToClient" boolean default false, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, number varchar, "agreementUuid" uuid,
        "programUuid" uuid, "periodFrom" date, "periodTo" date, "factBase" bigint, "ratePercent" numeric(9,4),
        "settledBefore" bigint, amount bigint, "createdAt" timestamp,
        "adjustmentAmount" bigint default 0, status varchar default 'confirmed', kind varchar not null default 'regular',
        "correctsSettlementUuid" uuid, "recalculationVersion" int not null default 0)`);
    await db.query(`CREATE TABLE rebate_settlement_line (id serial primary key, "settlementUuid" uuid, "documentId" varchar,
        "documentType" varchar, "baseDocumentId" varchar, "productErpId" varchar, quantity numeric(18,3), "baseAmount" bigint, "rebateAmount" bigint)`);
    const approvals = {
        holdRules: (c: never, _u: string, work: (tx: never, editable: boolean) => unknown) =>
            work(c, draft),
    };
    recipients = new RebateRecipientService(connection(), approvals as never);
    publications = new RebatePublicationService(connection());
    reads = new RebateRecipientReadService(connection());
    outbound = new RebateSettlementOutboundService(connection());
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    draft = true;
    await db.query(`TRUNCATE partner, partner_counterparty, counterparty, contract, rebate_agreement, rebate_program,
        rebate_program_participation, rebate_settlement, rebate_agreement_contract RESTART IDENTITY`);
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO counterparty VALUES (10, 'erp-10', 'Counted'), (11, 'erp-11', 'Office'), (99, 'erp-99', 'Foreign')`,
    );
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom") VALUES (1, 10, '2020-01-01'), (1, 11, '2020-01-01')`,
    );
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid", currency) VALUES ($1, '1', $2, 'RUB')`,
        [AGREEMENT, PARTNER],
    );
    await db.query(
        `INSERT INTO rebate_program (uuid, number, currency, status) VALUES ($1, '2', 'RUB', 'active')`,
        [PROGRAM],
    );
    await db.query(
        `INSERT INTO rebate_program_participation (uuid, "programUuid", "partnerUuid") VALUES ($1, $2, $3)`,
        [PARTICIPATION, PROGRAM, PARTNER],
    );
});

describe('rebate recipient', () => {
    it('takes the only counterparty, keeps a named one and never guesses between two', async () => {
        expect(await keep()).toBeNull();
        await recipients.setForAgreement(ctx, AGREEMENT, 11);
        expect(await keep()).toBe(11);
        await leave(11);
        expect(await keep()).toBeNull();
        expect(await stored('rebate_agreement')).toBe(11);
        await db.query(`UPDATE rebate_agreement SET "recipientCounterpartyId" = NULL`);
        expect(await keep()).toBe(10);
    });

    it('names a counterparty of the partner only, and only in a draft', async () => {
        expect(await code(recipients.setForAgreement(ctx, AGREEMENT, 99))).toBe(
            'RECIPIENT_NOT_OF_PARTNER',
        );
        draft = false;
        expect(await code(recipients.setForAgreement(ctx, AGREEMENT, 11))).toBe('NOT_EDITABLE');
        expect(await stored('rebate_agreement')).toBeNull();
    });

    it('locks the recipient of a participation once money was calculated for it', async () => {
        await pick(10);
        await pick(11);
        await settle();
        expect(await code(pick(10))).toBe('RECIPIENT_LOCKED');
        await leave(11);
        expect(await code(pick(10))).toBe('RECIPIENT_LOCKED');
        expect(await stored('rebate_program_participation')).toBe(11);
    });

    it('waits for a settlement being written and then refuses the change', async () => {
        await pick(10);
        let change: Promise<string> | undefined;
        await withAggregateLock(connection(), ctx, programLockKey(PROGRAM), async () => {
            change = code(pick(11));
            await new Promise(resolve => setTimeout(resolve, 200));
            await settle();
        });
        expect(await change).toBe('RECIPIENT_LOCKED');
        expect(await stored('rebate_program_participation')).toBe(10);
    });

    it('gives the ERP the named recipient and none once it left the partner', async () => {
        await pick(11);
        await settle();
        expect((await outbound.load(ctx, SETTLEMENT))?.recipientErpId).toBe('erp-11');
        expect(await reads.of(ctx, 'settlement', SETTLEMENT)).toMatchObject({
            name: 'Office',
            linked: true,
        });
        await leave(11);
        expect((await outbound.load(ctx, SETTLEMENT))?.recipientErpId).toBeNull();
        expect(
            await reads.of({ ...(ctx as object) } as never, 'settlement', SETTLEMENT),
        ).toMatchObject({ linked: false });
    });
});

describe('payout to a recipient without a live contract', () => {
    const send = (): Promise<string> =>
        assertRecipientInPartner(connection(), ctx, SETTLEMENT).then(
            () => 'ok',
            (e: { code: string }) => e.code,
        );

    it('is held for an agreement with covered contracts until the recipient has a live one', async () => {
        await db.query(`UPDATE rebate_agreement SET "recipientCounterpartyId" = 11`);
        await settle();
        await db.query(`UPDATE rebate_settlement SET "programUuid" = NULL, "agreementUuid" = $1`, [
            AGREEMENT,
        ]);
        expect(await send()).toBe('ok');
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 1)`, [AGREEMENT]);
        await db.query(
            `INSERT INTO contract ("counterpartyId", "finishedOn") VALUES ('11', '2026-01-31')`,
        );
        expect(await send()).toBe('RECIPIENT_NO_CONTRACT');
        await db.query(`INSERT INTO contract ("counterpartyId") VALUES ('11')`);
        expect(await send()).toBe('ok');
    });
});

describe('recipient contract with the organization of the settlement', () => {
    const has = async () => (await outbound.load(ctx, SETTLEMENT))?.recipientContractErpId ?? null;

    it('accepts an own or a main contract with that organization only', async () => {
        await pick(11);
        await settle();
        await db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId") VALUES ('10', 'org-1', 'k10')`,
        );
        expect(await has()).toBeNull();
        await db.query(`UPDATE counterparty SET "mainContractId" = 'k10' WHERE id = 11`);
        expect(await has()).toBe('k10');
        await db.query(`UPDATE counterparty SET "mainContractId" = NULL WHERE id = 11`);
        await db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId") VALUES ('11', 'org-1', 'k11')`,
        );
        expect(await has()).toBe('k11');
    });

    it('takes a contract of the settlement currency or of unknown currency, else flags a mismatch', async () => {
        await pick(11);
        await settle();
        const mismatch = async (): Promise<boolean | undefined> =>
            (await outbound.load(ctx, SETTLEMENT))?.recipientContractCurrencyMismatch;
        await db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId", currency) VALUES ('11', 'org-1', 'k-usd', 'USD')`,
        );
        expect(await has()).toBeNull();
        expect(await mismatch()).toBe(true);
        await db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId", currency) VALUES ('11', 'org-1', 'k-rub', 'RUB')`,
        );
        expect(await has()).toBe('k-rub');
        expect(await mismatch()).toBe(false);
        await db.query(`UPDATE contract SET currency = NULL WHERE "erpId" = 'k-rub'`);
        expect(await has()).toBe('k-rub');
        await db.query(`DELETE FROM contract WHERE "erpId" = 'k-rub'`);
        expect(await has()).toBeNull();
        expect(await mismatch()).toBe(true);
    });

    it('applies the same currency rule per organization of a multi-organization settlement', async () => {
        const parts = new RebateSettlementPartsService(connection());
        await db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId", currency)
             VALUES ('11', 'org-1', 'k1', 'RUB'), ('11', 'org-2', 'k2', 'USD'), ('11', 'org-3', 'k3', NULL)`,
        );
        const of = (org: string) => parts.recipientContract(ctx, 'erp-11', org, 'RUB');
        expect(await of('org-1')).toEqual({ erpId: 'k1', currencyMismatch: false });
        expect(await of('org-2')).toEqual({ erpId: null, currencyMismatch: true });
        expect(await of('org-3')).toEqual({ erpId: 'k3', currencyMismatch: false });
        expect(await of('org-4')).toEqual({ erpId: null, currencyMismatch: false });
    });
});

describe('organization of the settlement', () => {
    const organizations = async () =>
        (await outbound.load(ctx, SETTLEMENT))?.organizationIds.sort();
    const contracts = () =>
        db.query(
            `INSERT INTO contract ("counterpartyId", "organizationId", "erpId")
             VALUES ('10', 'org-1', 'k1'), ('11', 'org-2', 'k2')`,
        );

    it('is that of the covered contracts of an agreement, of all contracts without them', async () => {
        await contracts();
        await settle();
        await db.query(`UPDATE rebate_settlement SET "programUuid" = NULL, "agreementUuid" = $1`, [
            AGREEMENT,
        ]);
        expect(await organizations()).toEqual(['org-1', 'org-2']);
        await db.query(`INSERT INTO rebate_agreement_contract VALUES ($1, 2)`, [AGREEMENT]);
        expect(await organizations()).toEqual(['org-2']);
    });

    it('is taken from all contracts for a program', async () => {
        await contracts();
        await settle();
        expect(await organizations()).toEqual(['org-1', 'org-2']);
    });
});

describe('program publication', () => {
    const flags = async () => [
        (await db.query(`SELECT "publishedToClient" AS f FROM rebate_program`))[0].f,
        (await db.query(`SELECT "publishedToClient" AS f FROM rebate_program_participation`))[0].f,
    ];

    it('is internal by default and published only for an approved program', async () => {
        expect(await flags()).toEqual([false, false]);
        await db.query(`UPDATE rebate_program SET status = 'draft'`);
        expect(await code(publications.setProgram(ctx, PROGRAM, true))).toBe('NOT_PUBLISHABLE');
        expect(await code(publications.setParticipation(ctx, PROGRAM, PARTNER, true))).toBe(
            'NOT_PUBLISHABLE',
        );
        await db.query(`UPDATE rebate_program SET status = 'active'`);
        await publications.setProgram(ctx, PROGRAM, true);
        await publications.setParticipation(ctx, PROGRAM, PARTNER, true);
        expect(await flags()).toEqual([true, true]);
        await publications.setProgram(ctx, PROGRAM, false);
        expect(await flags()).toEqual([false, true]);
        expect(await code(publications.setParticipation(ctx, PROGRAM, PROGRAM, true))).toBe(
            'NOT_JOINED',
        );
    });
});
