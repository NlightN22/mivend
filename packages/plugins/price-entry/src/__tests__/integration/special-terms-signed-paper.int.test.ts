import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { SignedDocumentService, SignedDocumentSubjectRegistry } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import {
    SIGNED_COMMITMENT_KIND,
    SPECIAL_TERMS_OBJECT_TYPE,
    SpecialTermsSignedPaperService,
} from '../../special-terms-signed-paper/special-terms-signed-paper.service';

// Real Postgres: which contract a draft may take its signed paper on, and what counts as attached; the control policy is a double.
const { schema, extra } = testSchemaOptions('special_terms_signed_paper');
const DRAFT = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const ACTOR = { roleCodes: [], branchId: null };
const ctx = (): never => ({ activeUserId: 1 }) as never;

let db: DataSource;
let service: SpecialTermsSignedPaperService;
let registry: SignedDocumentSubjectRegistry;
let consequence: 'block' | 'warn' | null;

const attach = (contractId: number, subjectUuid: string, kind = SIGNED_COMMITMENT_KIND) =>
    db.query(
        `INSERT INTO contract_file ("contractId", kind, uuid, "fileName", "subjectType", "subjectUuid")
         VALUES ($1, $2, gen_random_uuid(), 'paper.pdf', $3, $4)`,
        [contractId, kind, SPECIAL_TERMS_OBJECT_TYPE, subjectUuid],
    );

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await db.initialize();
    for (const table of [
        `discount_grant_request (id serial primary key, uuid uuid, status varchar, "contractCommitmentId" int)`,
        `contract_commitment (id serial primary key, "contractId" int)`,
        `contract (id serial primary key, number varchar, name varchar)`,
        `contract_file (id serial primary key, "contractId" int, kind varchar, uuid uuid, "fileName" varchar, "subjectType" varchar, "subjectUuid" uuid)`,
        `required_signed_document (id serial primary key, uuid uuid, "objectType" varchar, "fileKind" varchar)`,
    ]) {
        await db.query(`CREATE TABLE ${table}`);
    }
    await db.query(`CREATE UNIQUE INDEX ON required_signed_document ("objectType", "fileKind")`);
    const connection = createTestConnection(db);
    registry = new SignedDocumentSubjectRegistry();
    service = new SpecialTermsSignedPaperService(
        connection,
        registry,
        new SignedDocumentService(connection),
        { evaluate: async () => ({ strongestConsequence: consequence }) } as never,
    );
    service.onModuleInit();
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    consequence = 'block';
    await db.query(
        `TRUNCATE discount_grant_request, contract_commitment, contract, contract_file, required_signed_document RESTART IDENTITY`,
    );
    await db.query(`INSERT INTO contract (number) VALUES ('1000000007'), ('1000000008')`);
    await db.query(`INSERT INTO contract_commitment ("contractId") VALUES (1)`);
    await db.query(
        `INSERT INTO discount_grant_request (uuid, status, "contractCommitmentId") VALUES ($1, 'draft', 1), ($2, 'draft', NULL)`,
        [DRAFT, OTHER],
    );
    await service.onApplicationBootstrap();
});

describe('special terms signed paper', () => {
    const subject = () => registry.get(SPECIAL_TERMS_OBJECT_TYPE)!;

    it('is attachable on the contract of the draft commitment only, and only while a draft', async () => {
        expect(await subject().canAttach(ctx(), DRAFT, 1)).toBe(true);
        expect(await subject().canAttach(ctx(), DRAFT, 2)).toBe(false);
        expect(await subject().canAttach(ctx(), OTHER, 1)).toBe(false);
        expect(await subject().canAttach(ctx(), '33333333-3333-4333-8333-333333333333', 1)).toBe(
            false,
        );
        await db.query(`UPDATE discount_grant_request SET status = 'submitted' WHERE uuid = $1`, [
            DRAFT,
        ]);
        expect(await subject().canAttach(ctx(), DRAFT, 1)).toBe(false);
    });

    it('seeds its rule once, however many times it starts', async () => {
        await service.onApplicationBootstrap();
        const rows = await db.query(`SELECT * FROM required_signed_document`);
        expect(rows).toHaveLength(1);
    });

    it('shows the paper missing, then attached; a paper of another subject does not count', async () => {
        expect((await service.view(ctx(), DRAFT))?.missing).toEqual([SIGNED_COMMITMENT_KIND]);
        await attach(1, OTHER);
        expect((await service.view(ctx(), DRAFT))?.missing).toEqual([SIGNED_COMMITMENT_KIND]);
        await attach(1, DRAFT);
        const view = await service.view(ctx(), DRAFT);
        expect(view?.missing).toEqual([]);
        expect(view?.attached).toHaveLength(1);
        expect(view?.contractNumber).toBe('1000000007');
    });

    it('has no view for a draft without a linked commitment', async () => {
        expect(await service.view(ctx(), OTHER)).toBeNull();
    });

    it('refuses filing while the paper is missing and the policy blocks; passes when attached', async () => {
        await expect(service.assertCanFile(ctx(), DRAFT, ACTOR)).rejects.toThrow(/signed paper/);
        await attach(1, DRAFT);
        await expect(service.assertCanFile(ctx(), DRAFT, ACTOR)).resolves.toBeUndefined();
    });

    it('lets a softer policy through and still refuses a draft without a commitment', async () => {
        consequence = 'warn';
        await expect(service.assertCanFile(ctx(), DRAFT, ACTOR)).resolves.toBeUndefined();
        await expect(service.assertCanFile(ctx(), OTHER, ACTOR)).rejects.toThrow(/signed paper/);
    });
});
