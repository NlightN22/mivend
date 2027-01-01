import type { EventBus } from '@vendure/core';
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
import { resolve } from 'node:path';
import {
    createMemoryObjectStore,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractFileService } from '../../contract-file/contract-file.service';
import { ContractFileReadService } from '../../contract-file/contract-file-read.service';
import { ContractFileStorageService } from '../../contract-file/contract-file-storage.service';
import { UNSCANNED_ACTIVE_CONTRACT_SQL } from '../../contract-file/contract-file-sql';
import type { SignedDocumentAttachGuard } from '../../signed-documents/signed-document-attach.guard';
import type { CounterpartyService } from '../../counterparty.service';
import type { TradingPointService } from '../../trading-point.service';

@Entity('contract')
class Contract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) erpId!: string | null;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) isCustomerContract!: boolean | null;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
}

@Entity('contract_amendment')
class Amendment {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) contractId!: number;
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
    @Column({ type: 'varchar', nullable: true }) verificationStatus!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) verifiedAt!: Date | null;
    @Column({ type: 'jsonb', nullable: true }) verificationFacts!: Record<string, unknown> | null;
    @Column({ type: 'boolean', default: false }) mismatchAcknowledged!: boolean;
}

@Entity('administrator')
class Administrator {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) firstName!: string | null;
    @Column({ type: 'varchar', nullable: true }) lastName!: string | null;
}

@Entity('counterparty')
class Counterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
}

// Variable path: the migration lives outside this package's tsconfig root.
const MIGRATION_PATH = resolve(
    __dirname,
    '../../../../../../apps/server/src/migrations/1791804600000-contract-file-amendment',
);

let dataSource: DataSource;
let service: ContractFileService;
let reader: ContractFileReadService;
let store: ReturnType<typeof createMemoryObjectStore>;
const visible = vi.fn(async (): Promise<unknown> => ({}));
const ownCounterparty = vi.fn(async (): Promise<number | null> => null);
const staff = { userHasPermissions: () => true, activeUserId: 1 } as unknown as RequestContext;
const customer = { userHasPermissions: () => false, activeUserId: 2 } as unknown as RequestContext;
const ctx = {} as RequestContext;
const TABLES: Record<string, unknown> = { Contract, ContractFile };
const { schema, extra } = testSchemaOptions('contract_file_amendment');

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

function upload(
    kind: string,
    contractId: number,
    amendmentId: number | null,
    name = 'agreement.pdf',
): ReturnType<ContractFileService['upload']> {
    const file = {
        filename: name,
        createReadStream: () => Readable.from([Buffer.from(`%PDF-1.4 ${name}`)]),
    };
    return service.upload(ctx, {
        contractId: String(contractId),
        kind,
        amendmentId: amendmentId === null ? null : String(amendmentId),
        file: Promise.resolve(file),
    });
}

async function seed(): Promise<{ contract: Contract; other: Contract; amendment: Amendment }> {
    const [cp] = await dataSource.getRepository(Counterparty).save([{ shortName: 'A' }]);
    const make = (): Promise<Contract> =>
        dataSource.getRepository(Contract).save({
            counterpartyId: String(cp.id),
            erpId: `k-${Math.random()}`,
            isCustomerContract: true,
            name: 'Contract',
        });
    const contract = await make();
    const other = await make();
    const amendment = await dataSource.getRepository(Amendment).save({ contractId: contract.id });
    return { contract, other, amendment };
}

const storedCount = (): number => store.keys().length;

beforeAll(async () => {
    store = createMemoryObjectStore();
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Counterparty, Contract, Amendment, ContractFile, Administrator],
        synchronize: true,
    });
    await dataSource.initialize();
    const counterparties = { findOneVisible: visible } as unknown as CounterpartyService;
    const storage = new ContractFileStorageService(store);
    service = new ContractFileService(
        connectionOver(dataSource),
        counterparties,
        storage,
        {
            assert: async () => null,
            grantsContractAccess: async () => false,
        } as unknown as SignedDocumentAttachGuard,
        { publish: async () => undefined } as unknown as EventBus,
    );
    reader = new ContractFileReadService(
        connectionOver(dataSource),
        counterparties,
        { getCounterpartyIdForUser: ownCounterparty } as unknown as TradingPointService,
        storage,
    );
    const runner = dataSource.createQueryRunner();
    await runner.query(`SET search_path TO "${schema}"`);
    await runner.query('ALTER TABLE contract_file DROP COLUMN "amendmentId"');
    const migration = (await import(MIGRATION_PATH)) as {
        ContractFileAmendment1791804600000: new () => { up(q: typeof runner): Promise<void> };
    };
    await new migration.ContractFileAmendment1791804600000().up(runner);
    await runner.release();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    visible.mockResolvedValue({});
    ownCounterparty.mockResolvedValue(null);
    for (const key of store.keys()) await store.delete(key);
    await dataSource.query(
        'TRUNCATE contract_file, contract_amendment, contract, counterparty RESTART IDENTITY',
    );
});

describe('amendment files: upload', () => {
    it('links the file to an amendment of the same contract', async () => {
        const { contract, amendment } = await seed();
        const saved = await upload('amendment', contract.id, amendment.id);
        expect(saved.amendmentId).toBe(amendment.id);
        expect(storedCount()).toBe(1);
    });

    it('refuses an amendment of another contract, writing nothing', async () => {
        const { other, amendment } = await seed();
        await expect(upload('amendment', other.id, amendment.id)).rejects.toThrow(
            'Amendment not found',
        );
        await expect(upload('amendment', other.id, 999)).rejects.toThrow('Amendment not found');
        expect(await dataSource.getRepository(ContractFile).count()).toBe(0);
        expect(storedCount()).toBe(0);
    });

    it('requires the amendment kind and an amendment together', async () => {
        const { contract, amendment } = await seed();
        await expect(upload('amendment', contract.id, null)).rejects.toThrow('amendment kind');
        await expect(upload('scan', contract.id, amendment.id)).rejects.toThrow('amendment kind');
        expect(storedCount()).toBe(0);
    });

    it('refuses a contract of a counterparty the caller does not see', async () => {
        const { contract, amendment } = await seed();
        visible.mockResolvedValue(null);
        await expect(upload('amendment', contract.id, amendment.id)).rejects.toThrow(
            'Contract not found',
        );
        expect(storedCount()).toBe(0);
    });

    it('freezes the link and the contract of a linked file in the database', async () => {
        const { contract, other, amendment } = await seed();
        await upload('amendment', contract.id, amendment.id);
        await expect(
            dataSource.query('UPDATE contract_file SET "contractId" = $1', [other.id]),
        ).rejects.toThrow('cannot be moved');
        await expect(
            dataSource.query('UPDATE contract_file SET "amendmentId" = NULL'),
        ).rejects.toThrow('cannot be moved');
        await dataSource.query(`UPDATE contract_file SET "fileName" = 'renamed.pdf'`);
    });
});

describe('amendment files: scan logic and reads', () => {
    it('leaves the scan requirement, hasScan and the contract file list untouched', async () => {
        const { contract, amendment } = await seed();
        await upload('amendment', contract.id, amendment.id);
        const flagged: Array<{ id: number }> = await dataSource.query(
            `SELECT c.id FROM counterparty c WHERE ${UNSCANNED_ACTIVE_CONTRACT_SQL}`,
        );
        expect(flagged).toHaveLength(1);
        const page = await reader.contractsOf(ctx, String(contract.counterpartyId), {
            withoutScan: true,
        });
        expect(page.items.map(i => i.id)).toEqual([String(contract.id), String(contract.id + 1)]);
        expect(page.items.every(i => !i.hasScan && i.files.length === 0)).toBe(true);
        await upload('scan', contract.id, null, 'scan.pdf');
        const after = await reader.contractsOf(ctx, String(contract.counterpartyId));
        const own = after.items.find(i => i.id === String(contract.id));
        expect(own?.hasScan).toBe(true);
        expect(own?.files.map(f => f.kind)).toEqual(['scan']);
    });

    it('groups the files by amendment in one read, newest first', async () => {
        const { contract, amendment } = await seed();
        const second = await dataSource.getRepository(Amendment).save({ contractId: contract.id });
        await upload('amendment', contract.id, amendment.id, 'a.pdf');
        await upload('amendment', contract.id, amendment.id, 'b.pdf');
        await upload('amendment', contract.id, second.id, 'c.pdf');
        const byAmendment = await reader.filesOfAmendments(ctx, contract.id);
        expect(byAmendment.get(String(amendment.id))?.map(f => f.fileName)).toEqual([
            'b.pdf',
            'a.pdf',
        ]);
        expect(byAmendment.get(String(second.id))?.map(f => f.fileName)).toEqual(['c.pdf']);
        expect(byAmendment.get(String(amendment.id))?.[0].sizeBytes).toBeGreaterThan(0);
    });

    it('is removed like any contract file', async () => {
        const { contract, amendment } = await seed();
        const saved = await upload('amendment', contract.id, amendment.id);
        expect(await service.remove(ctx, saved.uuid)).toBe(true);
        expect(storedCount()).toBe(0);
        expect((await reader.filesOfAmendments(ctx, contract.id)).size).toBe(0);
    });

    it('is downloadable by visible staff, hidden from a customer and from a hidden counterparty', async () => {
        const { contract, amendment } = await seed();
        const saved = await upload('amendment', contract.id, amendment.id);
        expect((await reader.readForDownload(staff, saved.uuid))?.fileName).toBe('agreement.pdf');
        ownCounterparty.mockResolvedValue(Number(contract.counterpartyId));
        expect(await reader.readForDownload(customer, saved.uuid)).toBeNull();
        visible.mockResolvedValue(null);
        expect(await reader.readForDownload(staff, saved.uuid)).toBeNull();
    });

    it('keeps amendment files out of the customer file list', async () => {
        const { contract, amendment } = await seed();
        await upload('amendment', contract.id, amendment.id);
        await upload('other', contract.id, null, 'o.pdf');
        ownCounterparty.mockResolvedValue(Number(contract.counterpartyId));
        const mine = await reader.myFiles(customer);
        expect(mine.items.map(f => f.fileName)).toEqual(['o.pdf']);
        expect(mine.totalItems).toBe(1);
    });
});
