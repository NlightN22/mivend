import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

// Plain mirror of the table shape: VendureEntity needs a bootstrapped EntityIdStrategy.
@Entity('external_approval_request')
@Index(['orderUuid', 'approvalType', 'version'], { unique: true })
class RequestMirror {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid' }) uuid!: string;
    @Column({ type: 'varchar' }) number!: string;
    @Column({ type: 'int' }) orderId!: number;
    @Column({ type: 'uuid' }) orderUuid!: string;
    @Column({ type: 'varchar' }) approvalType!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'varchar' }) bodyHash!: string;
    @Column({ type: 'jsonb' }) requestBody!: object;
    @Column({ type: 'uuid' }) idempotencyKey!: string;
}

const { schema, extra } = testSchemaOptions('external_approvals');
let dataSource: DataSource;

function row(
    orderUuid: string,
    version: number,
    approvalType = 'credit.limit-exceeded',
): RequestMirror {
    const uuid = randomUUID();
    return Object.assign(new RequestMirror(), {
        uuid,
        number: uuid.replace(/\D/g, '').slice(0, 12) || '1',
        orderId: 1,
        orderUuid,
        approvalType,
        version,
        bodyHash: 'hash',
        requestBody: {} as never,
        idempotencyKey: uuid,
    });
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [RequestMirror],
        synchronize: true,
    });
    await dataSource.initialize();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('ExternalApprovalRequest unique (orderUuid, approvalType, version)', () => {
    it('lets exactly one of many concurrent inserts for the same document version win', async () => {
        const orderUuid = randomUUID();
        const results = await Promise.allSettled(
            Array.from({ length: 8 }, () =>
                dataSource.getRepository(RequestMirror).insert(row(orderUuid, 1)),
            ),
        );
        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await dataSource.getRepository(RequestMirror).countBy({ orderUuid })).toBe(1);
    });

    it('allows a new version and a different approval type for the same order', async () => {
        const orderUuid = randomUUID();
        const repo = dataSource.getRepository(RequestMirror);
        await repo.insert(row(orderUuid, 1));
        await repo.insert(row(orderUuid, 2));
        await repo.insert(row(orderUuid, 1, 'other.type'));
        expect(await repo.countBy({ orderUuid })).toBe(3);
    });
});
