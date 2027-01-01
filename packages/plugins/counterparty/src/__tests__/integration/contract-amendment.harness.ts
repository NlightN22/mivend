import { DataSource } from 'typeorm';
import type { TransactionalConnection } from '@vendure/core';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { ContractAmendmentService } from '../../contract-amendment.service';
import type { ContractCreateInput } from '../../contract-edit-validation';
import { ContractEditService } from '../../contract-edit.service';
import { ContractRenewalService } from '../../contract-renewal.service';
import { ContractAmendment } from '../../entities/contract-amendment.entity';
import { Contract } from '../../entities/contract.entity';
import {
    createPriceTypeTables,
    TestContract,
    TestContractAmendment,
} from './contract-table.fixture';

const MAPPED = new Map<unknown, never>([
    [Contract, TestContract as never],
    [ContractAmendment, TestContractAmendment as never],
]);

export const baseInput: ContractCreateInput = {
    counterpartyId: '7',
    name: 'Supply',
    organizationId: 'org-1',
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    priceTypeId: 'pt-1',
    paymentKind: 'bank',
    contractType: 'type-1',
    contractKind: 'kind-1',
    settlementMode: 'by-orders',
    currency: 'RUB',
};

export interface Harness {
    dataSource: DataSource;
    connection: TransactionalConnection;
    edits: ContractEditService;
    renewal: ContractRenewalService;
    amendments: ContractAmendmentService;
    flags: { visible: boolean; writable: boolean };
    schema: string;
}

// Real Postgres, hand-rolled contract table; counters per document type like the real sequences.
export async function createHarness(
    name: string,
    entities: Array<new () => unknown> = [],
    mapped: Array<[unknown, unknown]> = [],
): Promise<Harness> {
    const { schema, extra } = testSchemaOptions(name);
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestContract, TestContractAmendment, ...entities],
        synchronize: true,
    });
    await dataSource.initialize();
    await createPriceTypeTables(dataSource);
    const base = createTestConnection(dataSource);
    const entityMap = new Map<unknown, unknown>([...MAPPED, ...mapped]);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (entityMap.get(entity) ?? entity) as never),
    } as unknown as TransactionalConnection;
    const counters = new Map<string, number>();
    const numbering = {
        next: async (_ctx: unknown, type: string) => {
            const n = (counters.get(type) ?? 0) + 1;
            counters.set(type, n);
            return String(n).padStart(7, '0');
        },
    } as never;
    const eventBus = { publish: () => undefined } as never;
    const flags = { visible: true, writable: true };
    const amendments = new ContractAmendmentService(connection, numbering);
    const edits = new ContractEditService(
        connection,
        { findOneVisible: async () => (flags.visible ? { id: 7 } : null) } as never,
        {
            assertCounterpartyWritable: async () => {
                if (!flags.writable) throw new (await import('@vendure/core')).ForbiddenError();
            },
        } as never,
        numbering,
        { hasMovements: async () => false } as never,
        { maxTermMonths: async () => 12 } as never,
        { assertKnown: async () => undefined } as never,
        { isExternalIdAllowed: async () => true } as never,
        amendments,
        eventBus,
    );
    const renewal = new ContractRenewalService(
        connection,
        edits,
        amendments,
        { maxTermMonths: async () => 12 } as never,
        eventBus,
    );
    return { dataSource, connection, edits, renewal, amendments, flags, schema };
}
