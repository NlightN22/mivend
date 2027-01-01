import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    Column,
    CreateDateColumn,
    DataSource,
    Entity,
    PrimaryGeneratedColumn,
    type EntityManager,
} from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { Readable } from 'node:stream';
import {
    createMemoryObjectStore,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractFileConfirmService } from '../../contract-file/contract-file-confirm.service';
import { ContractFileService } from '../../contract-file/contract-file.service';
import { ContractFileStorageService } from '../../contract-file/contract-file-storage.service';
import { VERIFIED_SIGNED_COPY_SQL } from '../../contract-file/contract-file-sql';
import type { SignedDocumentAttachGuard } from '../../signed-documents/signed-document-attach.guard';
import type { CounterpartyService } from '../../counterparty.service';

@Entity('contract')
class Contract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) counterpartyId!: string;
}

@Entity('contract_file')
class ContractFile {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'int' }) contractId!: number;
    @Column({ type: 'int', nullable: true }) amendmentId!: number | null;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar', nullable: true }) subjectType!: string | null;
    @Column({ type: 'uuid', nullable: true }) subjectUuid!: string | null;
    @Column({ type: 'varchar' }) fileName!: string;
    @Column({ type: 'varchar' }) mimeType!: string;
    @Column({ type: 'int' }) sizeBytes!: number;
    @Column({ type: 'varchar', nullable: true }) uploadedByAdministratorId!: string | null;
    @Column({ type: 'varchar', length: 64, nullable: true }) sha256!: string | null;
    @Column({ type: 'varchar', nullable: true }) origin!: string | null;
    @Column({ type: 'date', nullable: true }) signedOn!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) confirmedAt!: Date | null;
    @Column({ type: 'varchar', nullable: true }) confirmedByAdministratorId!: string | null;
    @CreateDateColumn() createdAt!: Date;
}

const TABLES: Record<string, unknown> = { Contract, ContractFile };
const { schema, extra } = testSchemaOptions('contract_file_confirm');
const ctx = {} as RequestContext;
const visible = vi.fn(async (): Promise<unknown> => ({}));
let dataSource: DataSource;
let files: ContractFileService;
let confirm: ContractFileConfirmService;
let contractId: number;

function connectionOver(source: DataSource): TransactionalConnection {
    const manager = (c: { em?: EntityManager }): EntityManager => c.em ?? source.manager;
    return {
        withTransaction: (c: { em?: EntityManager }, work: (c: unknown) => Promise<unknown>) =>
            c.em ? work({ em: c.em }) : source.transaction(em => work({ em })),
        getRepository: (c: { em?: EntityManager }, entity: { name: string }) =>
            TABLES[entity.name]
                ? manager(c).getRepository(TABLES[entity.name] as never)
                : { query: (sql: string, params?: unknown[]) => manager(c).query(sql, params) },
    } as unknown as TransactionalConnection;
}

const pdf = (text: string): Buffer => Buffer.from(`%PDF-1.4 ${text}`);

function upload(
    kind: string,
    content: Buffer,
    id = contractId,
): ReturnType<ContractFileService['upload']> {
    return files.upload(ctx, {
        contractId: String(id),
        kind,
        file: Promise.resolve({
            filename: 'f.pdf',
            mimetype: 'application/pdf',
            createReadStream: () => Readable.from([content]),
        }),
    });
}

const input = (fileUuid: string, over: Partial<{ origin: string; signedOn: string }> = {}) => ({
    fileUuid,
    origin: 'client-form',
    signedOn: '2026-12-01',
    ...over,
});

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Contract, ContractFile],
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = connectionOver(dataSource);
    files = new ContractFileService(
        connection,
        { findOneVisible: visible } as unknown as CounterpartyService,
        new ContractFileStorageService(createMemoryObjectStore()),
        {
            assert: async () => null,
            grantsContractAccess: async () => false,
        } as unknown as SignedDocumentAttachGuard,
    );
    confirm = new ContractFileConfirmService(connection, files);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    visible.mockResolvedValue({});
    await dataSource.query('TRUNCATE contract_file, contract RESTART IDENTITY');
    contractId = (await dataSource.getRepository(Contract).save({ counterpartyId: '1' })).id;
});

const verified = async (): Promise<boolean> =>
    (await dataSource.query(`SELECT ${VERIFIED_SIGNED_COPY_SQL('$1')} AS ok`, [contractId]))[0].ok;

describe('ContractFileConfirmService (real Postgres)', () => {
    it('an unconfirmed scan is not a verified signed copy; confirming it makes it one', async () => {
        const scan = await upload('scan', pdf('a'));
        expect(await verified()).toBe(false);
        expect(await confirm.hasVerifiedSignedCopy(ctx, contractId)).toBe(false);

        const done = await confirm.confirm(ctx, input(scan.uuid));

        expect(done).toMatchObject({ origin: 'client-form', signedOn: '2026-12-01' });
        expect(done.confirmedAt).toBeInstanceOf(Date);
        expect(await confirm.hasVerifiedSignedCopy(ctx, contractId)).toBe(true);
    });

    it('a confirmed file of another kind does not count as a signed copy', async () => {
        const other = await upload('other', pdf('o'));
        await expect(confirm.confirm(ctx, input(other.uuid))).rejects.toThrow(/fingerprint/);
        expect(await verified()).toBe(false);
    });

    it('refuses a second confirmation and a correction of an unconfirmed file', async () => {
        const scan = await upload('scan', pdf('b'));
        await expect(confirm.correct(ctx, input(scan.uuid))).rejects.toThrow(/not confirmed/);
        await confirm.confirm(ctx, input(scan.uuid));
        await expect(confirm.confirm(ctx, input(scan.uuid))).rejects.toThrow(/correction/);
    });

    it('a correction changes the origin and the day and keeps the confirmation', async () => {
        const scan = await upload('scan', pdf('c'));
        await confirm.confirm(ctx, input(scan.uuid));
        const fixed = await confirm.correct(
            ctx,
            input(scan.uuid, { origin: 'own-form', signedOn: '2026-11-30' }),
        );
        expect(fixed).toMatchObject({ origin: 'own-form', signedOn: '2026-11-30' });
        expect(await verified()).toBe(true);
    });

    it('a file of a contract the caller cannot see is refused and stays unconfirmed', async () => {
        const scan = await upload('scan', pdf('d'));
        visible.mockResolvedValue(null);
        await expect(confirm.confirm(ctx, input(scan.uuid))).rejects.toThrow(/Contract not found/);
        visible.mockResolvedValue({});
        expect(await verified()).toBe(false);
    });

    it('two staff members confirming at once end with exactly one confirmation', async () => {
        const scan = await upload('scan', pdf('e'));
        const results = await Promise.allSettled([
            confirm.confirm(ctx, input(scan.uuid, { signedOn: '2026-12-01' })),
            confirm.confirm(ctx, input(scan.uuid, { signedOn: '2026-12-02' })),
        ]);
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
        const row = await dataSource
            .getRepository(ContractFile)
            .findOneByOrFail({ uuid: scan.uuid });
        expect(['2026-12-01', '2026-12-02']).toContain(row.signedOn);
    });

    it('uploading the same bytes again returns the confirmed row and keeps its confirmation', async () => {
        const content = pdf('same');
        const first = await upload('scan', content);
        await confirm.confirm(ctx, input(first.uuid));

        const again = await upload('scan', content);

        expect(again.uuid).toBe(first.uuid);
        expect(await dataSource.getRepository(ContractFile).count()).toBe(1);
        expect(await verified()).toBe(true);
    });

    it('uploading different bytes replaces the scan, and the new one starts unconfirmed', async () => {
        const first = await upload('scan', pdf('one'));
        await confirm.confirm(ctx, input(first.uuid));
        await upload('scan', pdf('two'));
        expect(await verified()).toBe(false);
    });
});
