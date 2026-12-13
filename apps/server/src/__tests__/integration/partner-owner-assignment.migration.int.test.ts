import { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { PartnerOwnerAssignment1791806600000 } from '../../migrations/1791806600000-partner-owner-assignment';

const { schema, extra } = testSchemaOptions('partner_owner_assignment_migration');
let dataSource: DataSource;

beforeEach(async () => {
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE administrator (id integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '', "deletedAt" timestamp);
         CREATE TABLE partner (id serial PRIMARY KEY, "responsibleAdministratorId" varchar);
         CREATE INDEX "IDX_partner_responsible" ON partner ("responsibleAdministratorId");
         INSERT INTO administrator (id, "firstName", "lastName") VALUES (1, 'Ann', 'A'), (2, 'Bob', 'B');`,
    );
});

afterEach(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

// TypeORM wraps the whole migration in one transaction by default; the test does the same.
async function migrate(): Promise<void> {
    const runner = dataSource.createQueryRunner();
    await runner.startTransaction();
    try {
        await new PartnerOwnerAssignment1791806600000().up(runner);
        await runner.commitTransaction();
    } catch (e) {
        await runner.rollbackTransaction();
        throw e;
    } finally {
        await runner.release();
    }
}

describe('partner owner assignment migration', () => {
    it('copies every owner to one open assignment of the same person and drops the column', async () => {
        await dataSource.query(
            `INSERT INTO partner ("responsibleAdministratorId") VALUES ('1'), ('2'), ('1'), (NULL)`,
        );
        await migrate();
        const pairs = await dataSource.query(
            `SELECT oa."partnerId", sp."administratorId" FROM partner_owner_assignment oa
             JOIN staff_position sp ON sp.id = oa."positionId" WHERE oa."validTo" IS NULL ORDER BY oa."partnerId"`,
        );
        expect(pairs).toEqual([
            { partnerId: 1, administratorId: '1' },
            { partnerId: 2, administratorId: '2' },
            { partnerId: 3, administratorId: '1' },
        ]);
        expect(await dataSource.query(`SELECT 1 FROM staff_position`)).toHaveLength(2);
        const columns = await dataSource.query(
            `SELECT 1 FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'partner' AND column_name = 'responsibleAdministratorId'`,
            [schema],
        );
        expect(columns).toEqual([]);
    });

    it('fails and keeps the column and the data when an owner points to a missing administrator', async () => {
        await dataSource.query(
            `INSERT INTO partner ("responsibleAdministratorId") VALUES ('1'), ('99'), (NULL)`,
        );
        await expect(migrate()).rejects.toThrow(
            /partner owner copy failed: 2 owners, 1 assignments/,
        );
        const rows = await dataSource.query(
            `SELECT "responsibleAdministratorId" FROM partner ORDER BY id`,
        );
        expect(
            rows.map(
                (r: { responsibleAdministratorId: string | null }) => r.responsibleAdministratorId,
            ),
        ).toEqual(['1', '99', null]);
        const created = await dataSource.query(
            `SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name IN ('staff_position', 'partner_owner_assignment')`,
            [schema],
        );
        expect(created).toEqual([]);
    });

    it('fails when an owner is blank, since it cannot be copied', async () => {
        await dataSource.query(
            `INSERT INTO partner ("responsibleAdministratorId") VALUES ('1'), ('')`,
        );
        await expect(migrate()).rejects.toThrow(/partner owner copy failed/);
        expect(
            await dataSource.query(`SELECT 1 FROM partner WHERE "responsibleAdministratorId" = ''`),
        ).toHaveLength(1);
    });
});
