import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, EntityManager, PrimaryGeneratedColumn } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { SqlOrderFlowStore } from '../../order-flow.store';

class CustomFields {
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', default: 'NOT_REQUIRED' })
    approvalState!: string;
    @Column({ name: 'customFieldsApprovalreason', type: 'text', nullable: true })
    approvalReason!: string | null;
    @Column({ name: 'customFieldsApprovaldetail', type: 'text', nullable: true })
    approvalDetail!: string | null;
}

@Entity('order')
class Order {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'PaymentAuthorized' }) state!: string;
    @Column({ type: 'timestamp', default: () => "now() - interval '1 hour'" }) updatedAt!: Date;
    @Column(() => CustomFields, { prefix: false }) customFields!: CustomFields;
}

@Entity('reservation')
class Reservation {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'varchar' }) creationMethod!: string;
    @Column({ type: 'varchar', nullable: true }) confirmedByAdministratorId!: string | null;
}

@Entity('external_approval_request')
class ExternalApprovalRequest {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'varchar', default: 'credit.limit-exceeded' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'varchar', default: 'queued' }) status!: string;
    @Column({ type: 'varchar', nullable: true }) outcome!: string | null;
    @Column({ type: 'text', nullable: true }) outcomeReason!: string | null;
    @Column({ type: 'timestamptz', nullable: true }) nextRetryAt!: Date | null;
    @Column({ type: 'timestamptz', nullable: true }) completedAt!: Date | null;
    @Column({ type: 'timestamp', default: () => 'now()' }) updatedAt!: Date;
}

const { schema, extra } = testSchemaOptions('external_approvals_flow_store');
let dataSource: DataSource;
let store: SqlOrderFlowStore;
const ctx = {} as RequestContext;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [Order, Reservation, ExternalApprovalRequest],
        synchronize: true,
    });
    await dataSource.initialize();
    const managerOf = (c: RequestContext): EntityManager | undefined =>
        (c as unknown as { __manager?: EntityManager }).__manager;
    const connection = {
        getRepository: (c: RequestContext) => {
            const manager = managerOf(c) ?? dataSource.manager;
            return { query: manager.query.bind(manager) };
        },
    };
    store = new SqlOrderFlowStore(connection as never);
});

afterAll(async () => {
    await dataSource?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query(
        'TRUNCATE "order", reservation, external_approval_request RESTART IDENTITY',
    );
});

async function seed(state: string, method: string | null, admin: string | null = '42') {
    const [{ id }] = await dataSource.query(
        `INSERT INTO "order" ("customFieldsApprovalstate") VALUES ($1) RETURNING id`,
        [state],
    );
    if (method) {
        await dataSource.query(
            `INSERT INTO reservation ("orderId", status, "creationMethod", "confirmedByAdministratorId")
             VALUES ($1, 'active', $2, $3)`,
            [String(id), method, admin],
        );
    }
    return id as number;
}

describe('manager override store', () => {
    it('finds only orders awaiting a decision with an active manual reservation', async () => {
        const held = await seed('NEEDS_MANAGER_DECISION', 'manual');
        await seed('NEEDS_MANAGER_DECISION', 'external-approval');
        await seed('NEEDS_MANAGER_DECISION', null);
        await seed('APPROVED', 'manual');
        expect(await store.findManualHeld(ctx, 50)).toEqual([held]);
    });

    it('reads the acting administrator of the manual reservation', async () => {
        const id = await seed('NEEDS_MANAGER_DECISION', 'manual', '42');
        expect(await store.manualReservation(ctx, id)).toEqual({ administratorId: '42' });
        expect(await store.manualReservation(ctx, id + 1)).toBeNull();
    });

    it('records the override on the latest request only and completes it', async () => {
        const id = await seed('NEEDS_MANAGER_DECISION', 'manual');
        const insert = `INSERT INTO external_approval_request ("orderId", version, status, outcome, "nextRetryAt")
                        VALUES ($1, $2, $3, $4, now())`;
        await dataSource.query(insert, [id, 1, 'completed', 'rejected']);
        await dataSource.query(insert, [id, 2, 'failed', null]);
        await store.recordOverride(ctx, id, '42');
        const rows = await dataSource.query(
            `SELECT version, status, outcome, "outcomeReason", "nextRetryAt", "completedAt"
               FROM external_approval_request ORDER BY version`,
        );
        expect(rows[0]).toMatchObject({ status: 'completed', outcome: 'rejected' });
        expect(rows[1]).toMatchObject({
            status: 'completed',
            outcome: 'manager-approved',
            outcomeReason: 'administrator 42',
            nextRetryAt: null,
        });
        expect(rows[1].completedAt).not.toBeNull();
    });
});
