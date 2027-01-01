import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { CounterpartyService } from '../../counterparty.service';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
}

const { schema, extra } = testSchemaOptions('counterparty_get_by_id');
let dataSource: DataSource;
let service: CounterpartyService;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestCounterparty],
        synchronize: true,
    });
    await dataSource.initialize();
    service = Object.create(CounterpartyService.prototype) as CounterpartyService;
    Reflect.set(service, 'connection', createTestConnection(dataSource));
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('CounterpartyService.getById (real Postgres)', () => {
    it('reads the counterparty by its own id, as a number or a string, with no portal customer needed', async () => {
        const repo = dataSource.getRepository(TestCounterparty);
        const first = await repo.save({ shortName: 'First' });
        await repo.save({ shortName: 'Second' });

        expect((await service.getById(testRequestContext, first.id))?.shortName).toBe('First');
        expect((await service.getById(testRequestContext, String(first.id)))?.shortName).toBe(
            'First',
        );
    });

    it('answers null for an unknown id and never matches an id by a prefix of it', async () => {
        const repo = dataSource.getRepository(TestCounterparty);
        await dataSource.query(`SELECT setval(pg_get_serial_sequence('counterparty', 'id'), 11)`);
        await repo.save({ shortName: 'Twelve' });

        expect((await service.getById(testRequestContext, '1'))?.shortName).toBe('First');
        expect(await service.getById(testRequestContext, '3')).toBeNull();
        expect(await service.getById(testRequestContext, '99999')).toBeNull();
        expect((await service.getById(testRequestContext, '12'))?.shortName).toBe('Twelve');
    });
});
