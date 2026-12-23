import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import {
    SignedDocumentAttachGuard,
    SignedDocumentCheck,
    SignedDocumentService,
    SignedDocumentSubjectRegistry,
} from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { RebateCoveredContractsService } from '../../signed-documents/rebate-covered-contracts.service';
import { RebateDocumentSubjectService } from '../../signed-documents/rebate-document-subject.service';
import { RebateSignedDocumentsService } from '../../signed-documents/rebate-signed-documents.service';

// Real Postgres: the rule that a rebate agreement is filed and activated only with a signed document on each covered contract.
const { schema, extra } = testSchemaOptions('rebate_signed_documents');
const PARTNER = '11111111-1111-4111-8111-111111111111';
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_AGREEMENT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const KIND = 'supplementary-agreement';
const ctx = testRequestContext as never;

let db: DataSource;
let documents: RebateSignedDocumentsService;
let covered: RebateCoveredContractsService;
let guard: SignedDocumentAttachGuard;
let subject: RebateDocumentSubjectService;
let consequence: 'block' | 'warn' = 'block';
let draft = true;
let fileCounter = 0;

const code = (work: Promise<unknown>): Promise<string> =>
    work.then(
        () => 'ok:',
        (e: { code?: string; issues?: string[]; extensions?: { code?: string } }) =>
            `${e.code ?? e.extensions?.code ?? String(e)}:${(e.issues ?? []).join(',')}`,
    );
const attach = (contractId: number, agreementUuid = AGREEMENT, kind = KIND): Promise<unknown> =>
    db.query(
        `INSERT INTO contract_file (uuid, "contractId", kind, "fileName", "subjectType", "subjectUuid")
         VALUES (gen_random_uuid(), $1, $2, $3, 'rebate-agreement', $4)`,
        [contractId, kind, `signed-${++fileCounter}.pdf`, agreementUuid],
    );
const savedList = async (): Promise<number[]> =>
    (
        await db.query(`SELECT "contractId" FROM rebate_agreement_contract ORDER BY "contractId"`)
    ).map((r: { contractId: number }) => r.contractId);

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions(), schema, extra });
    await db.initialize();
    for (const sql of [
        `CREATE TABLE partner (id serial primary key, uuid uuid)`,
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int, "validFrom" date, "validTo" date)`,
        `CREATE TABLE contract (id serial primary key, number varchar, name varchar, "counterpartyId" varchar, "isActive" boolean default true, "isCustomerContract" boolean)`,
        `CREATE TABLE contract_file (id serial primary key, uuid uuid, "contractId" int, kind varchar, "fileName" varchar, "subjectType" varchar, "subjectUuid" uuid)`,
        `CREATE TABLE required_signed_document (id serial primary key, uuid uuid, "objectType" varchar, "fileKind" varchar, unique ("objectType", "fileKind"))`,
        `CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, metric varchar default 'turnover', "scaleMethod" varchar not null default 'whole-turnover', id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, "updatedAt" timestamp default now())`,
        `CREATE TABLE rebate_agreement_contract (id serial primary key, uuid uuid, "agreementUuid" uuid, "contractId" int, unique ("agreementUuid", "contractId"))`,
    ]) {
        await db.query(sql);
    }
    const connection = createTestConnection(db);
    const check = new SignedDocumentCheck({ registerCheck: () => undefined } as never);
    const checks = {
        evaluate: async (_c: never, _t: string, s: never) => {
            const findings = check.evaluate(s);
            return { findings, strongestConsequence: findings.length ? consequence : null };
        },
    };
    const documentService = new SignedDocumentService(connection);
    documents = new RebateSignedDocumentsService(
        connection,
        documentService,
        checks as never,
        { getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }) } as never,
    );
    covered = new RebateCoveredContractsService(connection, {
        holdRules: (c: never, _u: string, work: (tx: never, editable: boolean) => unknown) =>
            work(c, draft),
    } as never);
    const registry = new SignedDocumentSubjectRegistry();
    subject = new RebateDocumentSubjectService(connection, registry, {
        assertAgreement: async () => undefined,
    } as never);
    subject.onModuleInit();
    guard = new SignedDocumentAttachGuard(documentService, registry);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    consequence = 'block';
    draft = true;
    await db.query(`TRUNCATE partner, partner_counterparty, contract, contract_file, required_signed_document,
        rebate_agreement, rebate_agreement_contract RESTART IDENTITY`);
    await db.query(`INSERT INTO partner (uuid) VALUES ($1)`, [PARTNER]);
    await db.query(
        `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES
         (1, 10, '2020-01-01', NULL), (1, 11, '2020-01-01', NULL), (1, 12, '2020-01-01', '2021-01-01')`,
    );
    await db.query(`INSERT INTO contract (number, name, "counterpartyId", "isActive", "isCustomerContract") VALUES
        ('C-1', 'Main', '10', true, true), ('C-2', 'Second entity', '11', true, true),
        ('C-3', 'Dormant', '10', false, true), ('C-4', 'Supplier side', '10', true, false),
        ('C-5', 'Foreign', '99', true, true), ('C-6', 'Left the partner', '12', true, true)`);
    await db.query(
        `INSERT INTO rebate_agreement (uuid, number, "partnerUuid") VALUES ($1, '1', $2), ($3, '2', $2)`,
        [AGREEMENT, PARTNER, OTHER_AGREEMENT],
    );
    await subject.onApplicationBootstrap();
});

describe('covered contracts', () => {
    it('previews the active customer contracts of the linked counterparties until a list is saved', async () => {
        const list = await documents.covered(ctx, AGREEMENT);
        expect(list.map(c => [c.number, c.isDefault])).toEqual([
            ['C-1', true],
            ['C-2', true],
        ]);
    });

    it('saves a list of contracts of the partner and replaces it on the next call', async () => {
        await covered.set(ctx, AGREEMENT, [1, 3]);
        await covered.set(ctx, AGREEMENT, [2, 2]);
        expect(await savedList()).toEqual([2]);
        expect((await documents.covered(ctx, AGREEMENT))[0].isDefault).toBe(false);
    });

    it('refuses the whole call for a contract of another counterparty, a supplier-side one or a left one', async () => {
        await covered.set(ctx, AGREEMENT, [1]);
        expect(await code(covered.set(ctx, AGREEMENT, [1, 4, 5, 6]))).toBe(
            'CONTRACT_NOT_OF_PARTNER:4,5,6',
        );
        expect(await savedList()).toEqual([1]);
    });

    it('refuses an empty list and any change once the agreement is no longer a draft', async () => {
        expect(await code(covered.set(ctx, AGREEMENT, []))).toBe('COVERED_CONTRACTS_REQUIRED:');
        draft = false;
        expect(await code(covered.set(ctx, AGREEMENT, [1]))).toBe('NOT_EDITABLE:');
        expect(await code(covered.set(ctx, '00000000-0000-4000-8000-000000000000', [1]))).toBe(
            'NOT_FOUND:',
        );
    });
});

describe('filing gate', () => {
    it('refuses filing and names every covered contract without a signed document, saving the default list', async () => {
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe(
            'SIGNED_DOCUMENT_REQUIRED:1,2',
        );
        expect(await savedList()).toEqual([1, 2]);
    });

    it('names only the contract that still lacks its document', async () => {
        await covered.set(ctx, AGREEMENT, [1, 2]);
        await attach(2);
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe(
            'SIGNED_DOCUMENT_REQUIRED:1',
        );
    });

    it('allows filing when every covered contract has its document', async () => {
        await covered.set(ctx, AGREEMENT, [1, 2]);
        await attach(1);
        await attach(2);
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe('ok:');
        const view = await documents.view(ctx, AGREEMENT);
        expect(view?.blocking).toBe(false);
        expect(view?.documents.map(d => d.missing)).toEqual([[], []]);
    });

    it('does not count a document signed for another agreement or of another kind', async () => {
        await covered.set(ctx, AGREEMENT, [1]);
        await attach(1, OTHER_AGREEMENT);
        await attach(1, AGREEMENT, 'other');
        await db.query(
            `UPDATE contract_file SET "subjectType" = NULL, "subjectUuid" = NULL WHERE kind = 'other'`,
        );
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe(
            'SIGNED_DOCUMENT_REQUIRED:1',
        );
    });

    it('files with a missing document when the policy is softened, and says it is not blocking', async () => {
        consequence = 'warn';
        await covered.set(ctx, AGREEMENT, [1]);
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe('ok:');
        const view = await documents.view(ctx, AGREEMENT);
        expect(view?.blocking).toBe(false);
        expect(view?.documents[0].missing).toEqual([KIND]);
    });

    it('refuses an agreement whose partner has no contract to cover', async () => {
        await db.query(`UPDATE contract SET "isActive" = false`);
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe(
            'COVERED_CONTRACTS_REQUIRED:',
        );
    });

    it('keeps a saved list when filing, never replacing it by the default', async () => {
        await covered.set(ctx, AGREEMENT, [2]);
        await attach(2);
        expect(await code(documents.assertCanFile(ctx, AGREEMENT, PARTNER))).toBe('ok:');
        expect(await savedList()).toEqual([2]);
    });
});

describe('read', () => {
    it('answers null for an agreement that does not exist and lists attached files of a known one', async () => {
        expect(await documents.view(ctx, '00000000-0000-4000-8000-000000000000')).toBeNull();
        await covered.set(ctx, AGREEMENT, [1]);
        await attach(1);
        const view = await documents.view(ctx, AGREEMENT);
        expect(view?.defaulted).toBe(false);
        expect(view?.documents[0].attached.map(a => a.kind)).toEqual([KIND]);
    });
});

describe('activation gate', () => {
    it('blocks the activation after a signed document was removed since filing', async () => {
        await covered.set(ctx, AGREEMENT, [1]);
        await attach(1);
        expect(await documents.blocksActivation(ctx, AGREEMENT)).toBe(false);
        await db.query(`DELETE FROM contract_file`);
        expect(await documents.blocksActivation(ctx, AGREEMENT)).toBe(true);
        consequence = 'warn';
        expect(await documents.blocksActivation(ctx, AGREEMENT)).toBe(false);
    });
});

describe('attaching a signed document', () => {
    const assertAttach = (
        kind: string,
        contractId: number,
        type?: string,
        uuid?: string,
    ): Promise<string> =>
        code(guard.assert(ctx, { kind, contractId, subjectType: type, subjectUuid: uuid }));

    it('is allowed for a covered contract of the agreement only', async () => {
        await covered.set(ctx, AGREEMENT, [1]);
        expect(await assertAttach(KIND, 1, 'rebate-agreement', AGREEMENT)).toBe('ok:');
        expect(await assertAttach(KIND, 2, 'rebate-agreement', AGREEMENT)).toContain(
            'CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE',
        );
        expect(await assertAttach(KIND, 1, 'rebate-agreement', OTHER_AGREEMENT)).toContain(
            'CONTRACT_FILE_SUBJECT_NOT_ATTACHABLE',
        );
    });

    it('needs the object for a signed-document kind and takes none for any other kind', async () => {
        await covered.set(ctx, AGREEMENT, [1]);
        expect(await assertAttach(KIND, 1)).toContain('CONTRACT_FILE_SUBJECT_KIND_MISMATCH');
        expect(await assertAttach(KIND, 1, 'order', AGREEMENT)).toContain(
            'CONTRACT_FILE_SUBJECT_KIND_MISMATCH',
        );
        expect(await assertAttach(KIND, 1, 'rebate-agreement', 'not-a-uuid')).toContain(
            'CONTRACT_FILE_SUBJECT_KIND_MISMATCH',
        );
        expect(await assertAttach('scan', 1, 'rebate-agreement', AGREEMENT)).toContain(
            'CONTRACT_FILE_SUBJECT_KIND_MISMATCH',
        );
        expect(await assertAttach('scan', 1)).toBe('ok:');
    });
});

describe('rule seed', () => {
    it('inserts the rebate rule once however often it starts', async () => {
        await subject.onApplicationBootstrap();
        await subject.onApplicationBootstrap();
        const rows = await db.query(
            `SELECT "objectType", "fileKind" FROM required_signed_document`,
        );
        expect(rows).toEqual([{ objectType: 'rebate-agreement', fileKind: KIND }]);
    });
});
