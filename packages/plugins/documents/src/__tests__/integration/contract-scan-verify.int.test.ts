import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, CreateDateColumn, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
    EventBus,
    JobQueueService,
    RequestContext,
    RequestContextService,
    TransactionalConnection,
} from '@vendure/core';
import { ContractFileStorageService } from '@mivend/plugin-counterparty';
import { createHash, randomUUID } from 'node:crypto';
import {
    createMemoryObjectStore,
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractScanVerifyService } from '../../scan-verification/contract-scan-verify.service';
import { scanPdf, scanPng } from '../fixtures/scan-fixtures';

// VendureEntity gets its id column only at bootstrap, so the test owns a plain copy of the table.
@Entity('contract_file')
class ContractFile {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'int', nullable: true }) amendmentId!: number | null;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar' }) fileName!: string;
    @Column({ type: 'varchar' }) mimeType!: string;
    @Column({ type: 'int' }) sizeBytes!: number;
    @Column({ type: 'varchar', length: 64, nullable: true }) sha256!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) confirmedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) verificationStatus!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) verifiedAt!: Date | null;
    @Column({ type: 'jsonb', nullable: true }) verificationFacts!: Record<string, unknown> | null;
    @Column({ type: 'boolean', default: false }) mismatchAcknowledged!: boolean;
    @CreateDateColumn() createdAt!: Date;
}

@Entity('contract_document')
class ContractDocument {
    @PrimaryGeneratedColumn('uuid') uuid!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'varchar' }) templateKind!: string;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int', nullable: true }) amendmentId!: number | null;
    @Column({ type: 'varchar' }) fileKey!: string;
    @Column({ type: 'timestamp' }) issuedAt!: Date;
    @Column({ type: 'varchar' }) issuedByName!: string;
    @Column({ type: 'varchar', nullable: true }) language!: string | null;
    @Column({ type: 'varchar', length: 64, nullable: true }) bodySha256!: string | null;
}

const { schema, extra } = testSchemaOptions('contract_scan_verify');
const ctx = {} as RequestContext;
const CONTRACT = 7;
const BODY_SHA = 'a1b2c3d4'.padEnd(64, 'e');
const store = createMemoryObjectStore();
let db: DataSource;
let service: ContractScanVerifyService;
let storage: ContractFileStorageService;
let issued: { uuid: string; number: string };

const codeOf = (d: { uuid: string; number: string }, hash8 = 'a1b2c3d4'): string =>
    `mv1:${d.uuid}:${d.number}:${hash8}`;

async function issue(
    over: Partial<ContractDocument> = {},
): Promise<{ uuid: string; number: string }> {
    const uuid = randomUUID();
    const number = String(700000000 + Math.floor(Math.random() * 1e6));
    const fileKey = `contract-documents/${uuid}.pdf`;
    await store.put(fileKey, scanPdf([codeOf({ uuid, number }), codeOf({ uuid, number })]));
    await db.getRepository(ContractDocument).save(
        db.getRepository(ContractDocument).create({
            uuid,
            number,
            contractId: CONTRACT,
            templateKind: 'framework-contract',
            fileKey,
            issuedAt: new Date(),
            issuedByName: 'Staff',
            language: 'en',
            bodySha256: BODY_SHA,
            ...over,
        }),
    );
    return { uuid, number };
}

async function scan(
    data: Buffer,
    over: Partial<ContractFile> = {},
    mimeType = 'application/pdf',
): Promise<ContractFile> {
    const uuid = randomUUID();
    await storage.write(uuid, data);
    return db.getRepository(ContractFile).save(
        db.getRepository(ContractFile).create({
            uuid,
            contractId: CONTRACT,
            kind: 'scan',
            fileName: 'scan.pdf',
            mimeType,
            sizeBytes: data.length,
            sha256: createHash('sha256').update(data).digest('hex'),
            verificationStatus: 'pending',
            ...over,
        }),
    );
}

const state = async (uuid: string): Promise<ContractFile> =>
    (await db.getRepository(ContractFile).findOneByOrFail({ uuid })) as ContractFile;

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ContractFile, ContractDocument],
        synchronize: true,
    });
    await db.initialize();
    const base = createTestConnection(db);
    const connection = {
        getRepository: (c: unknown, entity: { name: string }) =>
            entity.name === 'ContractFile'
                ? db.getRepository(ContractFile)
                : entity.name === 'ContractDocument'
                  ? db.getRepository(ContractDocument)
                  : (
                        base as unknown as { getRepository: (c: unknown, e: unknown) => unknown }
                    ).getRepository(c, entity),
    } as unknown as TransactionalConnection;
    storage = new ContractFileStorageService(store);
    service = new ContractScanVerifyService(
        {} as JobQueueService,
        {} as RequestContextService,
        connection,
        {} as EventBus,
        storage,
        store,
    );
});

afterAll(async () => {
    await db.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await db.query(`TRUNCATE contract_file, contract_document RESTART IDENTITY`);
    issued = await issue();
});

describe('ContractScanVerifyService (real Postgres)', () => {
    it('finds the issued document of a scan of the same contract and stores what it read', async () => {
        const file = await scan(scanPdf([codeOf(issued), codeOf(issued)]));
        await service.verify(ctx, file.uuid);
        const row = await state(file.uuid);
        expect(row.verificationStatus).toBe('found');
        expect(row.verifiedAt).toBeInstanceOf(Date);
        expect(row.verificationFacts).toMatchObject({
            pages: 2,
            issuedPages: 2,
            documentNumber: issued.number,
            failed: [],
        });
    });

    it('reads a photographed scan', async () => {
        const file = await scan(await scanPng(codeOf(issued), 3), {}, 'image/png');
        await service.verify(ctx, file.uuid);
        expect((await state(file.uuid)).verificationStatus).toBe('partial');
        expect((await state(file.uuid)).verificationFacts).toMatchObject({
            documentNumber: issued.number,
            failed: ['page-count-differs'],
        });
    });

    it('is a mismatch when the code belongs to another contract, another hash, or nothing', async () => {
        const foreign = await issue({ contractId: CONTRACT + 1 });
        const a = await scan(scanPdf([codeOf(foreign)]));
        const b = await scan(scanPdf([codeOf(issued, 'deadbeef')]));
        const c = await scan(scanPdf([codeOf({ uuid: randomUUID(), number: '1' })]));
        for (const f of [a, b, c]) await service.verify(ctx, f.uuid);
        expect((await state(a.uuid)).verificationFacts?.failed).toContain('other-contract');
        expect((await state(b.uuid)).verificationFacts?.failed).toContain('hash-differs');
        expect((await state(c.uuid)).verificationFacts?.failed).toContain('document-unknown');
        for (const f of [a, b, c])
            expect((await state(f.uuid)).verificationStatus).toBe('mismatch');
    });

    it('checks the amendment of an amendment file', async () => {
        const amended = await issue({ amendmentId: 3 });
        const ok = await scan(scanPdf([codeOf(amended), codeOf(amended)]), {
            kind: 'amendment',
            amendmentId: 3,
        });
        const wrong = await scan(scanPdf([codeOf(amended), codeOf(amended)]), {
            kind: 'amendment',
            amendmentId: 4,
        });
        await service.verify(ctx, ok.uuid);
        await service.verify(ctx, wrong.uuid);
        expect((await state(ok.uuid)).verificationStatus).toBe('found');
        expect((await state(wrong.uuid)).verificationFacts?.failed).toContain('other-amendment');
    });

    it('is no-code for a scan without our code, and unreadable for a missing object or broken bytes', async () => {
        const blank = await scan(scanPdf([null]));
        const broken = await scan(Buffer.from('%PDF-1.4 broken'));
        const gone = await scan(scanPdf([null]));
        await storage.remove(gone.uuid);
        for (const f of [blank, broken, gone]) await service.verify(ctx, f.uuid);
        expect((await state(blank.uuid)).verificationStatus).toBe('no-code');
        expect((await state(broken.uuid)).verificationFacts?.failed).toEqual(['bad-file']);
        expect((await state(gone.uuid)).verificationStatus).toBe('unreadable');
        expect((await state(gone.uuid)).verificationFacts?.failed).toEqual(['file-missing']);
    });

    it('never confirms: a found scan stays unconfirmed', async () => {
        const file = await scan(scanPdf([codeOf(issued), codeOf(issued)]));
        await service.verify(ctx, file.uuid);
        expect((await state(file.uuid)).confirmedAt).toBeNull();
    });

    it('is idempotent: a second run, or a run for a finished file, changes nothing', async () => {
        const file = await scan(scanPdf([codeOf(issued), codeOf(issued)]));
        await service.verify(ctx, file.uuid);
        const first = await state(file.uuid);
        await db.query(
            `UPDATE contract_file SET "verificationStatus" = 'mismatch' WHERE uuid = $1`,
            [file.uuid],
        );
        await service.verify(ctx, file.uuid);
        expect((await state(file.uuid)).verificationStatus).toBe('mismatch');
        expect(first.verifiedAt).not.toBeNull();
        await service.verify(ctx, randomUUID());
    });

    it('writes nothing for bytes that were replaced while the job read them', async () => {
        const file = await scan(scanPdf([codeOf(issued), codeOf(issued)]));
        const store2 = storage;
        const realRead = store2.read.bind(store2);
        // The row is replaced by another upload (new hash, still pending) right after the job read the old bytes.
        store2.read = async uuid => {
            const data = await realRead(uuid);
            await db.query(`UPDATE contract_file SET sha256 = $2 WHERE uuid = $1`, [
                uuid,
                'f'.repeat(64),
            ]);
            return data;
        };
        try {
            await service.verify(ctx, file.uuid);
        } finally {
            store2.read = realRead;
        }
        const row = await state(file.uuid);
        expect(row.verificationStatus).toBe('pending');
        expect(row.verifiedAt).toBeNull();
    });

    it('reports a file whose stored bytes no longer match its hash as unreadable', async () => {
        const file = await scan(scanPdf([codeOf(issued)]), { sha256: '0'.repeat(64) });
        await service.verify(ctx, file.uuid);
        expect((await state(file.uuid)).verificationFacts?.failed).toEqual(['file-changed']);
    });
});
