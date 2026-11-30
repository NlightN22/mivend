import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department } from '@mivend/plugin-access-control';
import { ChangeJournalEntry } from '@mivend/plugin-change-journal';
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
import { SalesChannel } from '../../entities/sales-channel.entity';
import { Territory } from '../../entities/territory.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { SalesChannelService } from '../../sales-channel.service';
import { TerritoryCoverageService } from '../../territory-coverage.service';
import { TerritoryFillService } from '../../territory-fill.service';
import { TerritoryMemberService } from '../../territory-member.service';
import { TerritoryReadService } from '../../territory-read.service';
import { TerritoryCompositionService } from '../../territory-composition.service';
import { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryWriteService } from '../../territory-write.service';

const ENTITIES = [
    SalesChannel,
    Territory,
    TerritoryMember,
    TerritoryAssignee,
    Counterparty,
    Department,
    ChangeJournalEntry,
];

export interface Fixture {
    schema: string;
    ctx: RequestContext;
    dataSource: DataSource;
    members: TerritoryMemberService;
    fill: TerritoryFillService;
    coverage: TerritoryCoverageService;
    channels: SalesChannelService;
    write: TerritoryWriteService;
    read: TerritoryReadService;
    composition: TerritoryCompositionService;
    // Mutable test knobs: the caller's scope, the counterparties it sees (null = all), the administrators' departments.
    state: {
        scope: AccessScope;
        visible: number[] | null;
        departments: Map<string, string | null>;
    };
    reset: () => Promise<void>;
    counterparty: (isActive: boolean, departmentId?: string) => Promise<Counterparty>;
    channel: (name: string, active?: boolean) => Promise<SalesChannel>;
    territory: (name: string, departmentErpId: string, channelName: string) => Promise<Territory>;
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
    const channelOf = async (name: string): Promise<SalesChannel> => {
        const repo = dataSource.getRepository(SalesChannel);
        return (
            (await repo.findOneBy({ name })) ?? repo.save(new SalesChannel({ name, active: true }))
        );
    };
    const read = new TerritoryReadService(connection, scopes);
    const members = new TerritoryMemberService(connection, scopes, counterparties);
    return {
        schema,
        ctx: testRequestContext,
        dataSource,
        channels: new SalesChannelService(connection),
        members,
        coverage: new TerritoryCoverageService(connection, scopes),
        fill: new TerritoryFillService(connection, scopes, counterparties, members),
        write: new TerritoryWriteService(connection, scopes, directory),
        read,
        composition: new TerritoryCompositionService(connection, read),
        state,
        reset: async () => {
            await dataSource.query(
                'TRUNCATE "territory_member", "territory_assignee", "territory", "sales_channel", "counterparty", "department" RESTART IDENTITY CASCADE',
            );
            state.scope = { kind: 'all', administratorId: '1' };
            state.visible = null;
            state.departments = new Map();
        },
        counterparty: (isActive, departmentId) => {
            sequence += 1;
            return dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: `Legal ${sequence}`,
                    shortName: `Short ${sequence}`,
                    isActive,
                    departmentId: departmentId ?? null,
                } as never),
            );
        },
        channel: async (name, active = true) => {
            const channel = await channelOf(name);
            if (channel.active === active) return channel;
            channel.active = active;
            return dataSource.getRepository(SalesChannel).save(channel);
        },
        territory: async (name, departmentErpId, channelName) => {
            const channel = await channelOf(channelName);
            return dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId,
                    channelId: Number(channel.id),
                    headAdministratorId: '1',
                }),
            );
        },
    };
}
