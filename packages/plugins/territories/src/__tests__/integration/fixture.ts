import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department } from '@mivend/plugin-access-control';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { AdministratorDirectory } from '../../administrator-directory';
import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryMemberService } from '../../territory-member.service';
import { TerritoryReadService } from '../../territory-read.service';
import { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryWriteService } from '../../territory-write.service';

const ENTITIES = [Territory, TerritoryMember, TerritoryAssignee, Counterparty, Department];

export interface Fixture {
    schema: string;
    ctx: RequestContext;
    dataSource: DataSource;
    members: TerritoryMemberService;
    write: TerritoryWriteService;
    read: TerritoryReadService;
    // Mutable test knobs: the caller's scope, the counterparties it sees (null = all), the administrators' departments.
    state: {
        scope: AccessScope;
        visible: number[] | null;
        departments: Map<string, string | null>;
    };
    reset: () => Promise<void>;
    counterparty: (isActive: boolean) => Promise<Counterparty>;
    territory: (code: string, departmentErpId: string, channel: string) => Promise<Territory>;
}

export async function createFixture(tag: string): Promise<Fixture> {
    const { schema, extra } = testSchemaOptions(tag);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    const state: Fixture['state'] = {
        scope: { kind: 'all', administratorId: '1' },
        visible: null,
        departments: new Map(),
    };
    const accessScope = { resolveTerritoryScope: async () => state.scope } as never;
    const administrators = { findOneByUserId: async () => null } as never;
    const counterparties = {
        visibleFilteredQb: async () => {
            const qb = dataSource.getRepository(Counterparty).createQueryBuilder('c');
            if (state.visible) {
                qb.where(state.visible.length ? 'c.id IN (:...visibleIds)' : '1 = 0', {
                    visibleIds: state.visible,
                });
            }
            return qb;
        },
    } as never;
    const directory = {
        departmentOf: async (_ctx: unknown, id: string) => state.departments.get(id),
    } as unknown as AdministratorDirectory;
    const scopes = new TerritoryScopeService(connection, accessScope, administrators);
    let sequence = 0;
    return {
        schema,
        ctx: testRequestContext,
        dataSource,
        members: new TerritoryMemberService(connection, scopes, counterparties),
        write: new TerritoryWriteService(connection, scopes, directory),
        read: new TerritoryReadService(connection, scopes, counterparties),
        state,
        reset: async () => {
            await dataSource.query(
                'TRUNCATE "territory_member", "territory_assignee", "territory", "counterparty", "department" RESTART IDENTITY CASCADE',
            );
            state.scope = { kind: 'all', administratorId: '1' };
            state.visible = null;
            state.departments = new Map();
        },
        counterparty: isActive => {
            sequence += 1;
            return dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: `Legal ${sequence}`,
                    shortName: `Short ${sequence}`,
                    isActive,
                } as never),
            );
        },
        territory: (code, departmentErpId, channel) =>
            dataSource
                .getRepository(Territory)
                .save(new Territory({ code, name: code, departmentErpId, channel })),
    };
}
