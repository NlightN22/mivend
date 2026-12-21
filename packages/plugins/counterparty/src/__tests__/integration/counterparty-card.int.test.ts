import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { findContractPaymentTerm, findInnTwins } from '../../counterparty-card.queries';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) inn!: string | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
}

@Entity('customer')
class TestCustomer {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) customFieldsCounterpartyid!: string | null;
    @Column({ type: 'varchar', nullable: true }) customFieldsPortalrole!: string | null;
    @Column({ type: 'timestamp', nullable: true }) deletedAt!: Date | null;
}

@Entity('contract')
class TestContract {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'varchar' }) counterpartyId!: string;
    @Column({ type: 'int', nullable: true }) paymentDelayDays!: number | null;
    @Column({ type: 'boolean', default: true }) isActive!: boolean;
    @Column({ type: 'boolean', nullable: true }) isCustomerContract!: boolean | null;
    @Column({ type: 'date', nullable: true }) finishedOn!: string | null;
}

let dataSource: DataSource;
let connection: TransactionalConnection;
const ctx = {} as RequestContext;
const { schema, extra } = testSchemaOptions('counterparty_card');
const scope = (value: unknown): AccessScopeService =>
    ({
        resolveCounterpartyScope: vi.fn(async () => value),
        managerClause: vi.fn(() => null),
    }) as unknown as AccessScopeService;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCounterparty, TestCustomer, TestContract],
        synchronize: true,
    });
    await dataSource.initialize();
    connection = {
        getRepository: () => dataSource.getRepository(TestCounterparty),
    } as unknown as TransactionalConnection;
    const counterparties = dataSource.getRepository(TestCounterparty);
    await counterparties.save([
        { shortName: 'Self', inn: '7700-1', branchId: 'a' },
        { shortName: 'Holder', inn: '77001', branchId: 'a' },
        { shortName: 'Elsewhere', inn: '77001', branchId: 'b' },
        { shortName: 'Gone', inn: '77001', branchId: 'a', isActive: false },
    ]);
    await dataSource.getRepository(TestCustomer).save({ customFieldsCounterpartyid: '2' });
    const contract = { counterpartyId: '1', name: 'Supply' };
    await dataSource.getRepository(TestContract).save([
        { ...contract, erpId: 'main', number: '100-1', paymentDelayDays: 14 },
        { ...contract, erpId: 'side', number: '100-2', paymentDelayDays: 30 },
        {
            ...contract,
            erpId: 'old',
            number: '100-3',
            paymentDelayDays: 90,
            finishedOn: '2020-01-01',
        },
    ]);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

const self = { id: 1, inn: '7700-1' };

describe('counterparty card facts', () => {
    it('lists the active twins with their portal access', async () => {
        const twins = await findInnTwins(connection, scope({ kind: 'all' }), ctx, self);

        expect(twins).toEqual([
            { id: '3', shortName: 'Elsewhere', hasPortalAccess: false },
            { id: '2', shortName: 'Holder', hasPortalAccess: true },
        ]);
    });

    it('hides a twin outside the visibility of the caller', async () => {
        const branch = scope({ kind: 'department', branchId: 'a' });

        const twins = await findInnTwins(connection, branch, ctx, self);

        expect(twins.map(t => t.shortName)).toEqual(['Holder']);
    });

    it('takes the term from the main contract and says when another running one differs', async () => {
        const term = await findContractPaymentTerm(connection, ctx, {
            id: 1,
            mainContractId: 'main',
        });

        expect(term).toEqual({
            days: 14,
            contractNumber: '100-1',
            contractName: 'Supply',
            otherContractsDiffer: true,
        });
    });

    it('shows the days every running contract shares when none is the main one', async () => {
        await dataSource
            .getRepository(TestContract)
            .save({
                erpId: 'one',
                number: '200-1',
                name: 'Supply',
                counterpartyId: '3',
                paymentDelayDays: 7,
            });

        const term = await findContractPaymentTerm(connection, ctx, {
            id: 3,
            mainContractId: null,
        });

        expect(term).toMatchObject({ days: 7, contractNumber: null });
    });

    it('has no term without a main contract when the contracts differ', async () => {
        const term = await findContractPaymentTerm(connection, ctx, {
            id: 1,
            mainContractId: null,
        });

        expect(term).toMatchObject({ days: null, contractNumber: null });
    });
});
