import { createHash } from 'crypto';
import { resolve } from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    Column,
    DataSource,
    Entity,
    EntitySchema,
    PrimaryGeneratedColumn,
    type EntityManager,
    type EntitySchemaColumnOptions,
} from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createMemoryObjectStore,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';
import {
    ContractFileStorageService,
    ContractStreamFileService,
    MAX_CONTRACT_FILE_BYTES,
} from '@mivend/plugin-counterparty';

import { ContractFileSyncService } from '../../../contract-file-sync.service';
import { ContractFileStreamHandler } from '../../../handlers/contract-file.handler';
import { MissingReferenceError } from '../../../types';

// Variable path: the migration lives outside this package's tsconfig root.
const MIGRATION_PATH = resolve(
    __dirname,
    '../../../../../../../apps/server/src/migrations/1791837000000-contract-file-erp.ts',
);

// VendureEntity's columns need a bootstrapped Vendure, so the tables are mapped by hand.
@Entity('contract')
class TestContract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
}

const text = (nullable = true): EntitySchemaColumnOptions => ({ type: 'varchar', nullable });
const mirrorSchema = new EntitySchema({
    name: 'ContractFileErp',
    tableName: 'contract_file_erp',
    columns: {
        id: { type: Number, primary: true, generated: true },
        createdAt: { type: 'timestamp', createDate: true },
        updatedAt: { type: 'timestamp', updateDate: true },
        entityId: text(false),
        version: text(false),
        contractErpId: text(),
        fileName: text(),
        mimeType: text(),
        sizeBytes: { type: 'int', nullable: true },
        contentHash: text(),
        addedAt: { type: 'timestamp', nullable: true },
        downloadUrl: { type: 'text', nullable: true },
        downloadUrlExpiresAt: { type: 'timestamp', nullable: true },
        isDeleted: { type: 'boolean', default: false },
        status: text(false),
        contractFileUuid: { type: 'uuid', nullable: true },
        syncQueuedAt: { type: 'timestamp', nullable: true },
        lastError: { type: 'text', nullable: true },
    },
});
const fileSchema = new EntitySchema({
    name: 'ContractFile',
    tableName: 'contract_file',
    columns: {
        id: { type: Number, primary: true, generated: true },
        uuid: { type: 'uuid' },
        contractId: { type: 'int' },
        amendmentId: { type: 'int', nullable: true },
        kind: text(false),
        subjectType: text(),
        subjectUuid: { type: 'uuid', nullable: true },
        fileName: text(false),
        mimeType: text(false),
        sizeBytes: { type: 'int' },
        uploadedByAdministratorId: text(),
    },
});

const PDF = Buffer.from('%PDF-1.4 first');
const PDF2 = Buffer.from('%PDF-1.4 second');
const TIFF = Buffer.from([0x49, 0x49, 0x2a, 0x00, 1, 2]);
const EXE = Buffer.from('MZ binary');
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

const { schema, extra } = testSchemaOptions('contract_file_stream');
const ctx = {} as RequestContext;
let dataSource: DataSource;
let store: ReturnType<typeof createMemoryObjectStore>;
let handler: ContractFileStreamHandler;
let sync: ContractFileSyncService;
const served = new Map<string, Buffer>();
const enqueued: string[] = [];

type Ctx = { em?: EntityManager };

function connectionOver(source: DataSource): TransactionalConnection {
    const manager = (c: Ctx): EntityManager => c.em ?? source.manager;
    const tables: Record<string, unknown> = {
        ContractFileErp: mirrorSchema,
        ContractFile: fileSchema,
        Contract: TestContract,
    };
    return {
        withTransaction: (c: Ctx, work: (c: unknown) => Promise<unknown>) =>
            c.em ? work(c) : source.transaction(em => work({ em })),
        getRepository: (c: Ctx, entity: { name: string }) =>
            manager(c).getRepository(tables[entity.name] as never),
    } as unknown as TransactionalConnection;
}

function event(overrides: Record<string, unknown> = {}, body = PDF): Record<string, unknown> {
    const url = `https://files.example/${sha256(body)}`;
    served.set(url, body);
    return {
        version: '1',
        contractId: 'k-1',
        fileName: 'scan.pdf',
        mimeType: 'application/pdf',
        sizeBytes: String(body.length),
        contentHash: sha256(body),
        addedAt: '2026-01-01T00:00:00Z',
        downloadUrl: url,
        downloadUrlExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
        ...overrides,
    };
}

// Apply inside a transaction and run the after-commit actions, as the inbox processor does.
async function deliver(payload: Record<string, unknown>, entityId = 'f-1'): Promise<string> {
    const outcome = await dataSource.transaction(em =>
        handler.apply({ em } as unknown as RequestContext, entityId, payload),
    );
    for (const action of outcome.afterCommit ?? []) await action(ctx);
    return outcome.kind;
}

const files = async (): Promise<Array<Record<string, unknown>>> =>
    (await dataSource.getRepository(fileSchema).find()) as Array<Record<string, unknown>>;
const mirror = (): Promise<unknown> =>
    dataSource.getRepository(mirrorSchema).findOneBy({ entityId: 'f-1' });

async function download(payload = event()): Promise<void> {
    await deliver(payload);
    await sync.syncFile(ctx, 'f-1');
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestContract, fileSchema, mirrorSchema],
    });
    await dataSource.initialize();
    await dataSource.query(
        'create table contract (id serial primary key, "erpId" varchar not null)',
    );
    await dataSource.query(`insert into contract ("erpId") values ('k-1')`);
    await dataSource.query(
        `create table contract_file (id serial primary key, uuid uuid not null, "contractId" int not null,
         "amendmentId" int, kind varchar not null, "subjectType" varchar, "subjectUuid" uuid,
         "fileName" varchar not null, "mimeType" varchar not null, "sizeBytes" int not null,
         "uploadedByAdministratorId" varchar)`,
    );
    // The real migration builds the mirror table.
    const { ContractFileErp1791837000000 } = await import(MIGRATION_PATH);
    const runner = dataSource.createQueryRunner();
    await runner.query(`set search_path to "${schema}"`);
    await new ContractFileErp1791837000000().up(runner);
    await runner.release();
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
            await new Promise(resolve => setTimeout(resolve, 100));
            return new Response(served.get(url) ?? '', { status: served.has(url) ? 200 : 404 });
        }),
    );
});

beforeEach(async () => {
    await dataSource.query('truncate contract_file, contract_file_erp');
    served.clear();
    enqueued.length = 0;
    store = createMemoryObjectStore();
    const connection = connectionOver(dataSource);
    const streamFiles = new ContractStreamFileService(
        connection,
        new ContractFileStorageService(store),
    );
    sync = new ContractFileSyncService({} as never, {} as never, connection, streamFiles);
    vi.spyOn(sync, 'enqueue').mockImplementation(async (_ctx, id) => {
        enqueued.push(id);
    });
    handler = new ContractFileStreamHandler(connection, streamFiles, sync);
});

afterAll(async () => {
    vi.unstubAllGlobals();
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('contract-file stream against real Postgres', () => {
    it('creates one scan for an event delivered twice', async () => {
        const payload = event();
        await download(payload);
        await download(payload);

        const [file, ...rest] = await files();
        expect(rest).toHaveLength(0);
        expect(file).toMatchObject({
            kind: 'scan',
            fileName: 'scan.pdf',
            mimeType: 'application/pdf',
            sizeBytes: PDF.length,
            uploadedByAdministratorId: null,
        });
        expect(store.keys()).toEqual([`contract-files/${file.uuid}`]);
        expect(enqueued).toEqual(['f-1']);
    });

    it('creates one scan when two download jobs race, and two writers race on the event', async () => {
        const payload = event();
        await Promise.all([deliver(payload), deliver(payload)]);
        await Promise.all([sync.syncFile(ctx, 'f-1'), sync.syncFile(ctx, 'f-1')]);

        expect(await files()).toHaveLength(1);
        expect(store.keys()).toHaveLength(1);
        expect(await dataSource.getRepository(mirrorSchema).count()).toBe(1);
    });

    it('brings a scan removed in the portal back when the same content is delivered again', async () => {
        await download();
        await dataSource.getRepository(fileSchema).clear();

        await download();

        expect(await files()).toHaveLength(1);
        expect(enqueued).toEqual(['f-1', 'f-1']);
    });

    it('drops a download overtaken by a deletion', async () => {
        await deliver(event());
        const job = sync.syncFile(ctx, 'f-1');
        await deliver(event({ version: '2', isDeleted: true }));
        await job;

        expect(await files()).toHaveLength(0);
        expect(store.keys()).toHaveLength(0);
    });

    it('replaces the file on a newer version and ignores an older one', async () => {
        await download(event({ version: '2' }, PDF2));
        expect(await deliver(event({ version: '1' }))).toBe('noop');
        await download(event({ version: '3' }));

        const all = await files();
        expect(all).toHaveLength(1);
        expect(all[0].sizeBytes).toBe(PDF.length);
        expect(store.keys()).toEqual([`contract-files/${all[0].uuid}`]);
    });

    it('deletes only the file the stream created and stays deleted', async () => {
        await dataSource.getRepository(fileSchema).insert({
            uuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
            contractId: 1,
            kind: 'scan',
            fileName: 'portal.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 1,
            uploadedByAdministratorId: '7',
        });
        await download();
        await deliver(event({ version: '2', isDeleted: true }));
        expect(await deliver(event({ version: '2' }))).toBe('noop');
        await sync.syncFile(ctx, 'f-1');

        expect((await files()).map(f => f.fileName)).toEqual(['portal.pdf']);
        expect(store.keys()).toHaveLength(0);
    });

    it('retries a missing contract instead of dropping the event', async () => {
        await expect(deliver(event({ contractId: 'unknown' }))).rejects.toThrow(
            MissingReferenceError,
        );
        expect(await mirror()).toBeNull();
    });

    it('keeps a file with an empty contract reference as failed and never retries it', async () => {
        const empty = '00000000-0000-0000-0000-000000000000';
        expect(await deliver(event({ contractId: empty }))).toBe('noop');
        expect(await mirror()).toMatchObject({
            status: 'failed',
            contractErpId: empty,
            lastError: 'no contract reference in the source system',
        });
        expect(await deliver(event({ contractId: empty }))).toBe('noop');
        expect(await files()).toHaveLength(0);
    });

    it('fails an expired link until a later event brings a fresh one', async () => {
        await download(event({ downloadUrlExpiresAt: '2000-01-01T00:00:00Z' }));
        expect(await mirror()).toMatchObject({
            status: 'failed',
            lastError: 'download link expired, reseed the file',
        });

        await download(event());
        expect(await mirror()).toMatchObject({ status: 'downloaded', lastError: null });
        expect(await files()).toHaveLength(1);
    });

    it('accepts TIFF', async () => {
        await download(event({ fileName: 'scan.tif' }, TIFF));
        expect((await files())[0].mimeType).toBe('image/tiff');
    });

    it.each([
        ['wrong type', event, EXE, {}, 'file type is not allowed'],
        ['hash mismatch', event, PDF, { contentHash: '0'.repeat(64) }, 'content hash mismatch'],
        [
            'oversized',
            event,
            PDF,
            { sizeBytes: String(MAX_CONTRACT_FILE_BYTES + 1) },
            'file exceeds the size limit',
        ],
    ])('rejects %s', async (_name, build, body, overrides, reason) => {
        await download(build(overrides, body));

        expect(await mirror()).toMatchObject({ status: 'failed', lastError: reason });
        expect(await files()).toHaveLength(0);
        expect(store.keys()).toHaveLength(0);
    });
});
