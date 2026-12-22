import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { ForbiddenError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    createPartnerOwnerTables,
    createTestConnection,
    testRequestContext,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { CounterpartyService } from '../../counterparty.service';

@Entity('counterparty')
class TestCounterparty {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) shortName!: string;
    @Column({ type: 'varchar', nullable: true }) assignedManagerId!: string | null;
}

const { schema, extra } = testSchemaOptions('counterparty_partner_owner_scope');
let dataSource: DataSource;
const scopeService = Object.create(AccessScopeService.prototype) as AccessScopeService;

async function visibleTo(administratorId: number): Promise<string[]> {
    const qb = dataSource.getRepository(TestCounterparty).createQueryBuilder('c');
    scopeService.applyOwnCounterpartyFilter(qb, 'c', {
        kind: 'own',
        administratorId,
    } as never);
    return (await qb.orderBy('c.id').getMany()).map(c => c.shortName);
}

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
    await createPartnerOwnerTables(dataSource);
    await dataSource.query(`
        CREATE TABLE counterparty_team_member ("counterpartyId" varchar, "administratorId" varchar);
        CREATE TABLE partner (id serial PRIMARY KEY);
        INSERT INTO counterparty ("shortName", "assignedManagerId") VALUES
            ('assigned-to-7', '7'), ('owned-partner-7', NULL), ('other-partner-8', NULL),
            ('ended-link-7', NULL), ('unlinked', NULL);
        INSERT INTO partner DEFAULT VALUES;
        INSERT INTO partner DEFAULT VALUES;
        INSERT INTO partner DEFAULT VALUES;
        INSERT INTO staff_position ("administratorId") VALUES ('7'), ('8');
        INSERT INTO partner_owner_assignment ("partnerId", "positionId", "validFrom") VALUES
            (1, 1, '2020-01-01'), (2, 2, '2020-01-01'), (3, 1, '2020-01-01');
        INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo") VALUES
            (1, 2, '2020-01-01', NULL), (2, 3, '2020-01-01', NULL), (3, 4, '2020-01-01', '2020-12-31');
    `);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('a manager sees the counterparties of the partners they own', () => {
    it('adds a client linked today to a partner owned by the caller to the own book', async () => {
        expect(await visibleTo(7)).toEqual(['assigned-to-7', 'owned-partner-7']);
    });

    it('never shows the client of a partner another manager owns, an ended link or an unlinked client', async () => {
        const seen = await visibleTo(8);
        expect(seen).toEqual(['other-partner-8']);
        for (const hidden of ['owned-partner-7', 'ended-link-7', 'unlinked', 'assigned-to-7'])
            expect(seen).not.toContain(hidden);
    });

    it('shows nothing of this kind to a caller who owns no partner', async () => {
        expect(await visibleTo(9)).toEqual([]);
    });
});

describe('a partner owner acts for the counterparty of the partner (acting session, order readiness)', () => {
    const asCaller = (team: string[], writable: boolean): CounterpartyService => {
        const service = Object.create(CounterpartyService.prototype) as Record<string, unknown>;
        service.connection = createTestConnection(dataSource);
        service.accessScopeService = {
            assertCounterpartyWritable: async () => {
                if (!writable) throw new ForbiddenError();
            },
            myTeamAdministratorIds: async () => team,
        };
        return service as unknown as CounterpartyService;
    };
    const check = (service: CounterpartyService, id: number) =>
        service.assertWritableOrOfOwnedPartner(testRequestContext, { id } as never);

    it('lets the owner, and a superior of the owner, act for a client of the partner', async () => {
        await expect(check(asCaller(['7'], false), 2)).resolves.toBeUndefined();
        await expect(check(asCaller(['9', '7'], false), 2)).resolves.toBeUndefined();
    });

    it('refuses a manager of another partner, an ended link and an unlinked client', async () => {
        for (const id of [2, 4, 5])
            await expect(check(asCaller(['8'], false), id)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(check(asCaller(['7'], false), 4)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(check(asCaller([], false), 2)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('keeps the normal write scope: a caller who may write needs no partner', async () => {
        await expect(check(asCaller([], true), 5)).resolves.toBeUndefined();
    });
});
