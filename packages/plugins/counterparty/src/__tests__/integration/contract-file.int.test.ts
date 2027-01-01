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
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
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

// VendureEntity's primary column needs a bootstrapped EntityIdStrategy, so hand-rolled tables stand in.
@Entity('contract')
class Contract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) erpId!: string | null;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'varchar' }) organizationId!: string;
    @Column({ type: 'varchar' }) priceTypeId!: string;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) isCustomerContract!: boolean | null;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar' }) contractKind!: string;
    @Column({ type: 'varchar' }) contractType!: string;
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
class TestAdministrator {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) firstName!: string | null;
    @Column({ type: 'varchar', nullable: true }) lastName!: string | null;
}

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'varchar' }) shortName!: string;
}

let guardSubject: { subjectType: string; subjectUuid: string } | null = null;
let objectGrantsContract = false;
const noSubjects = {
    assert: async () => guardSubject,
    grantsContractAccess: async () => objectGrantsContract,
} as unknown as SignedDocumentAttachGuard;
let dataSource: DataSource;
let service: ContractFileService;
let reader: ContractFileReadService;
let store: ReturnType<typeof createMemoryObjectStore>;
const visible = vi.fn(async (): Promise<unknown> => ({}));
const ctx = {} as RequestContext;
const TABLES: Record<string, unknown> = { Contract, ContractFile };
const { schema, extra } = testSchemaOptions('contract_file');

// Maps the production entity classes the service asks for onto the hand-rolled ones.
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
    contractId: string,
    filename = 'scan.pdf',
    mimetype = 'application/pdf',
    content: Buffer = Buffer.from(`%PDF-1.4 ${filename}`),
): ReturnType<ContractFileService['upload']> {
    const file = {
        filename,
        mimetype,
        createReadStream: () => Readable.from([content]),
    };
    return service.upload(ctx, { contractId, kind, file: Promise.resolve(file) });
}

const storedUuids = (): string[] => store.keys().map(k => k.replace('contract-files/', ''));

async function seedContract(
    counterpartyId: number,
    fields: Partial<Contract> = {},
): Promise<Contract> {
    return dataSource.getRepository(Contract).save(
        dataSource.getRepository(Contract).create({
            erpId: `k-${Math.random()}`,
            counterpartyId: String(counterpartyId),
            organizationId: 'org',
            priceTypeId: 'pt',
            contractKind: 'customer',
            contractType: 'sale',
            isActive: true,
            isCustomerContract: true,
            name: 'Contract',
            ...fields,
        }),
    );
}

async function oneContract(): Promise<Contract> {
    const [cp] = await dataSource.getRepository(TestCounterparty).save([{ shortName: 'A' }]);
    return seedContract(cp.id);
}

async function unscannedCounterparties(): Promise<number[]> {
    const rows: Array<{ id: number }> = await dataSource.query(
        `SELECT c.id FROM counterparty c WHERE ${UNSCANNED_ACTIVE_CONTRACT_SQL} ORDER BY c.id`,
    );
    return rows.map(r => r.id);
}

beforeAll(async () => {
    store = createMemoryObjectStore();
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCounterparty, Contract, ContractFile, TestAdministrator],
        synchronize: true,
    });
    await dataSource.initialize();
    service = new ContractFileService(
        connectionOver(dataSource),
        { findOneVisible: visible } as unknown as CounterpartyService,
        new ContractFileStorageService(store),
        noSubjects,
        { publish: async () => undefined } as unknown as EventBus,
    );
    reader = new ContractFileReadService(
        connectionOver(dataSource),
        { findOneVisible: visible } as unknown as CounterpartyService,
        {} as TradingPointService,
        new ContractFileStorageService(store),
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    guardSubject = null;
    objectGrantsContract = false;
    visible.mockResolvedValue({});
    for (const key of store.keys()) await store.delete(key);
    await dataSource.query('TRUNCATE contract_file, contract, counterparty RESTART IDENTITY');
});

describe('contract scan requirement filter', () => {
    it('flags only counterparties with an active customer contract lacking a scan', async () => {
        const [a, b, c, d, e] = await dataSource
            .getRepository(TestCounterparty)
            .save(['A', 'B', 'C', 'D', 'E'].map(shortName => ({ shortName })));
        await seedContract(a.id);
        const scanned = await seedContract(b.id);
        await seedContract(c.id, { isActive: false });
        await seedContract(d.id, { isCustomerContract: false });
        const poaOnly = await seedContract(e.id);
        await upload('scan', String(scanned.id), 'b.pdf');
        await upload('power-of-attorney-scan', String(poaOnly.id));
        expect(await unscannedCounterparties()).toEqual([a.id, e.id]);
    });
});

describe('contractsOf listing', () => {
    it('lists flagged and awaiting-ERP contracts, never an ERP contract without the flag', async () => {
        const [cp] = await dataSource.getRepository(TestCounterparty).save([{ shortName: 'A' }]);
        await seedContract(cp.id, { name: 'flagged' });
        await seedContract(cp.id, { name: 'awaiting', erpId: null, isCustomerContract: null });
        await seedContract(cp.id, { name: 'erp-false', isCustomerContract: false });
        await seedContract(cp.id, { name: 'erp-null', isCustomerContract: null });
        const all = await reader.contractsOf(ctx, String(cp.id));
        expect(all.items.map(i => i.name).sort()).toEqual(['awaiting', 'flagged']);
        expect(all.totalItems).toBe(2);
    });

    it('withoutScan keeps the flagged contract and drops the awaiting-ERP one', async () => {
        const [cp] = await dataSource.getRepository(TestCounterparty).save([{ shortName: 'A' }]);
        await seedContract(cp.id, { name: 'flagged' });
        await seedContract(cp.id, { name: 'awaiting', erpId: null, isCustomerContract: null });
        const unscanned = await reader.contractsOf(ctx, String(cp.id), { withoutScan: true });
        expect(unscanned.items.map(i => i.name)).toEqual(['flagged']);
    });
});

describe('ContractFileService', () => {
    it('keeps one scan row and one file per contract when scans are uploaded concurrently', async () => {
        const contract = await oneContract();
        await Promise.all(
            Array.from({ length: 5 }, (_, i) => upload('scan', String(contract.id), `s${i}.pdf`)),
        );
        const rows = await dataSource.getRepository(ContractFile).find();
        expect(rows).toHaveLength(1);
        expect(storedUuids()).toEqual([rows[0].uuid]);
    });

    it('accumulates files of other kinds and keeps the original file name', async () => {
        const contract = await oneContract();
        await upload('other', String(contract.id), 'a.pdf');
        await upload('other', String(contract.id), 'b.pdf');
        const rows = await dataSource.getRepository(ContractFile).find({ order: { id: 'ASC' } });
        expect(rows.map(r => r.fileName)).toEqual(['a.pdf', 'b.pdf']);
        expect(storedUuids()).toHaveLength(2);
    });

    it('stores the SHA-256 of the received bytes, computed by the server', async () => {
        const contract = await oneContract();
        const content = Buffer.from('%PDF-1.4 fingerprint');
        const saved = await upload(
            'scan',
            String(contract.id),
            'f.pdf',
            'application/pdf',
            content,
        );
        const row = await dataSource
            .getRepository(ContractFile)
            .findOneByOrFail({ uuid: saved.uuid });
        expect(row.sha256).toBe(createHash('sha256').update(content).digest('hex'));
    });

    it('stores the same SHA-256 for the same bytes on another contract', async () => {
        const [cp] = await dataSource.getRepository(TestCounterparty).save([{ shortName: 'A' }]);
        const a = await seedContract(cp.id);
        const b = await seedContract(cp.id);
        const content = Buffer.from('%PDF-1.4 same bytes');
        const first = await upload('scan', String(a.id), 'x.pdf', 'application/pdf', content);
        const second = await upload('scan', String(b.id), 'y.pdf', 'application/pdf', content);
        const rows = await dataSource
            .getRepository(ContractFile)
            .find({ where: [{ uuid: first.uuid }, { uuid: second.uuid }] });
        const expected = createHash('sha256').update(content).digest('hex');
        expect(rows.map(r => r.sha256)).toEqual([expected, expected]);
    });

    it('replacing the scan removes the previous object', async () => {
        const contract = await oneContract();
        const first = await upload('scan', String(contract.id), 'first.pdf');
        const second = await upload('scan', String(contract.id), 'second.pdf');
        expect(storedUuids()).toEqual([second.uuid]);
        expect(storedUuids()).not.toContain(first.uuid);
    });

    it('refuses a contract of a counterparty the caller does not see, writing nothing', async () => {
        const contract = await oneContract();
        visible.mockResolvedValue(null);
        await expect(upload('scan', String(contract.id))).rejects.toThrow('Contract not found');
        expect(await dataSource.getRepository(ContractFile).count()).toBe(0);
        expect(storedUuids()).toEqual([]);
    });

    it('rejects an unknown kind and a non-PDF, non-image file without writing', async () => {
        const contract = await oneContract();
        await expect(upload('passport', String(contract.id))).rejects.toThrow('Unknown');
        await expect(
            upload('other', String(contract.id), 'x.pdf', 'application/pdf', Buffer.from('<html>')),
        ).rejects.toThrow('PDF');
        expect(storedUuids()).toEqual([]);
    });

    it('stores the type found in the content, not the declared one', async () => {
        const contract = await oneContract();
        const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
        await upload('other', String(contract.id), 'pic.pdf', 'application/pdf', png);
        const [row] = await dataSource.getRepository(ContractFile).find();
        expect(row.mimeType).toBe('image/png');
    });

    it('removes the row and the file once, a repeat answers false', async () => {
        const contract = await oneContract();
        const saved = await upload('scan', String(contract.id));
        expect(await service.remove(ctx, saved.uuid)).toBe(true);
        expect(await service.remove(ctx, saved.uuid)).toBe(false);
        expect(storedUuids()).toEqual([]);
        expect(await dataSource.getRepository(ContractFile).count()).toBe(0);
    });

    it('leaves no orphan file when the database write fails', async () => {
        const contract = await oneContract();
        await dataSource.query('ALTER TABLE contract_file RENAME TO contract_file_off');
        try {
            await expect(upload('scan', String(contract.id))).rejects.toThrow();
        } finally {
            await dataSource.query('ALTER TABLE contract_file_off RENAME TO contract_file');
        }
        expect(storedUuids()).toEqual([]);
    });
});

describe('signed documents bound to an object', () => {
    const FIRST = {
        subjectType: 'rebate-agreement',
        subjectUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    };
    const SECOND = {
        subjectType: 'rebate-agreement',
        subjectUuid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    const filesOf = (
        contractId: number,
    ): Promise<Array<{ kind: string; subjectUuid: string | null }>> =>
        dataSource.query(
            `SELECT kind, "subjectUuid" FROM contract_file WHERE "contractId" = $1 ORDER BY id`,
            [contractId],
        );

    it('stores the object, replaces only the earlier file of the same object and leaves other objects and scans', async () => {
        const contract = await oneContract();
        await upload('scan', String(contract.id));
        guardSubject = FIRST;
        const first = await upload('supplementary-agreement', String(contract.id), 'a1.pdf');
        guardSubject = SECOND;
        await upload('supplementary-agreement', String(contract.id), 'b1.pdf');
        guardSubject = FIRST;
        await upload('supplementary-agreement', String(contract.id), 'a2.pdf');
        expect(await filesOf(contract.id)).toEqual([
            { kind: 'scan', subjectUuid: null },
            { kind: 'supplementary-agreement', subjectUuid: SECOND.subjectUuid },
            { kind: 'supplementary-agreement', subjectUuid: FIRST.subjectUuid },
        ]);
        expect(storedUuids()).not.toContain(first.uuid);
        expect(storedUuids()).toHaveLength(3);
    });

    it('attaches to a contract outside the caller counterparties when the object grants the contract, and refuses without that grant', async () => {
        const contract = await oneContract();
        visible.mockResolvedValue(null);
        guardSubject = FIRST;
        await expect(upload('supplementary-agreement', String(contract.id))).rejects.toThrow(
            'Contract not found',
        );
        expect(await filesOf(contract.id)).toEqual([]);
        objectGrantsContract = true;
        await upload('supplementary-agreement', String(contract.id));
        expect(await filesOf(contract.id)).toEqual([
            { kind: 'supplementary-agreement', subjectUuid: FIRST.subjectUuid },
        ]);
    });

    it('lists the object on the file', async () => {
        const contract = await oneContract();
        guardSubject = FIRST;
        await upload('supplementary-agreement', String(contract.id));
        const [row] = await reader.filesOfContracts({} as never, [contract.id]);
        expect([row.kind, row.subjectType, row.subjectUuid]).toEqual([
            'supplementary-agreement',
            FIRST.subjectType,
            FIRST.subjectUuid,
        ]);
    });
});
