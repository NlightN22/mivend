import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Department, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { ChangeJournalEntry } from '@mivend/plugin-change-journal';
import type { AccessScope } from '@mivend/plugin-access-control';
import { Counterparty, CounterpartyGroupErp } from '@mivend/plugin-counterparty';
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
import { TerritoryControl } from '../../entities/territory-control.entity';
import { TerritoryAssignee } from '../../entities/territory-assignee.entity';
import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import { SalesChannelService } from '../../sales-channel.service';
import { TerritoryControlService } from '../../territory-control.service';
import { TerritoryCoverageService } from '../../territory-coverage.service';
import { TerritoryFillService } from '../../territory-fill.service';
import { TerritoryMemberService } from '../../territory-member.service';
import { TerritoryReadService } from '../../territory-read.service';
import { TerritoryCompositionService } from '../../territory-composition.service';
import { TerritoryScopeService } from '../../territory-scope.service';
import { TerritoryTransferApplyService } from '../../territory-transfer-apply.service';
import { TerritoryTransferReadService } from '../../territory-transfer-read.service';
import { TerritoryTransferTargetsService } from '../../territory-transfer-targets.service';
import { TerritoryTransferService } from '../../territory-transfer.service';
import { TerritoryWriteService } from '../../territory-write.service';
import { TransferRequestPort } from '../../transfer-request.port';

const ENTITIES = [
    SalesChannel,
    TerritoryControl,
    CounterpartyGroupErp,
    Territory,
    TerritoryMember,
    TerritoryAssignee,
    TerritoryTransferRequest,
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
    controls: TerritoryControlService;
    write: TerritoryWriteService;
    read: TerritoryReadService;
    composition: TerritoryCompositionService;
    transfers: TerritoryTransferService;
    transferApply: TerritoryTransferApplyService;
    transferRead: TerritoryTransferReadService;
    targets: TerritoryTransferTargetsService;
    // Transfer ids the port was asked to send or cancel.
    port: { enqueued: number[]; cancelled: number[] };
    // Mutable test knobs: the caller's scope, the counterparties it sees (null = all), the administrators' departments.
    state: {
        scope: AccessScope;
        visible: number[] | null;
        departments: Map<string, string | null>;
        // Administrator id to the administrator ids of the team below and including them (default: only themselves).
        teams: Map<string, string[]>;
        // ERP user ids of a team when it holds people without an administrator (default: `erp-<administrator id>`).
        teamErpIds: Map<string, string[]>;
        // true reads the team from the real hierarchy tables instead of `teams`.
        realHierarchy: boolean;
        erpIds: Map<string, string>;
        // Administrators whose role lacks the assignee right.
        notAssignees: Set<string>;
    };
    reset: () => Promise<void>;
    counterparty: (
        isActive: boolean,
        departmentId?: string,
        groupErpId?: string,
        managerId?: string,
    ) => Promise<Counterparty>;
    // Registers the ERP group and watches it in the channel.
    watch: (groupErpId: string, channelName: string) => Promise<void>;
    channel: (name: string, active?: boolean) => Promise<SalesChannel>;
    territory: (
        name: string,
        departmentErpId: string,
        channelName: string,
        headId?: string,
    ) => Promise<Territory>;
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
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "deletedAt" timestamp, "customFieldsErpid" varchar(255));
         CREATE TABLE "employee_manager" ("id" serial PRIMARY KEY, "erpId" varchar NOT NULL, "managerErpIds" varchar[] NOT NULL DEFAULT '{}', "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false)`,
    );
    const connection = createTestConnection(dataSource);
    const state: Fixture['state'] = {
        scope: { kind: 'all', administratorId: '1' },
        visible: null,
        departments: new Map(),
        teams: new Map(),
        teamErpIds: new Map(),
        realHierarchy: false,
        notAssignees: new Set(),
        erpIds: new Map([
            ['1', 'erp-1'],
            ['2', 'erp-2'],
        ]),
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
        erpIdOf: async (_ctx: unknown, id: string) => state.erpIds.get(id) ?? null,
        candidates: async (_ctx: unknown, _team: string[] | null, onlyId?: string) =>
            onlyId && !state.notAssignees.has(onlyId)
                ? [{ id: onlyId, name: `Person ${onlyId}` }]
                : [],
    } as unknown as AdministratorDirectory;
    const realTeams = new ReportingHierarchyService(connection);
    const hierarchy = {
        team: async (ctx: RequestContext, id: string) => {
            if (state.realHierarchy) return realTeams.team(ctx, id);
            const ids = state.teams.get(id) ?? [id];
            return {
                administratorIds: ids,
                erpIds: state.teamErpIds.get(id) ?? ids.map(i => `erp-${i}`),
            };
        },
    } as never;
    const scopes = new TerritoryScopeService(connection, accessScope, administrators, hierarchy);
    let sequence = 0;
    const channelOf = async (name: string): Promise<SalesChannel> => {
        const repo = dataSource.getRepository(SalesChannel);
        return (
            (await repo.findOneBy({ name })) ?? repo.save(new SalesChannel({ name, active: true }))
        );
    };
    const read = new TerritoryReadService(connection, scopes);
    const members = new TerritoryMemberService(connection, scopes, counterparties);
    const port = { enqueued: [] as number[], cancelled: [] as number[] };
    const transferPort = {
        enqueue: async (_ctx: unknown, id: number) => void port.enqueued.push(id),
        cancel: async (_ctx: unknown, id: number) => void port.cancelled.push(id),
    } as unknown as TransferRequestPort;
    let transferNumber = 0;
    const numbering = {
        next: async () => `001${String(++transferNumber).padStart(7, '0')}`,
    } as never;
    const transferApply = new TerritoryTransferApplyService(connection);
    return {
        schema,
        ctx: testRequestContext,
        dataSource,
        channels: new SalesChannelService(connection),
        controls: new TerritoryControlService(connection),
        members,
        coverage: new TerritoryCoverageService(connection, scopes),
        fill: new TerritoryFillService(connection, scopes, counterparties, members),
        write: new TerritoryWriteService(connection, scopes, directory),
        read,
        composition: new TerritoryCompositionService(connection, read),
        transfers: new TerritoryTransferService(
            connection,
            scopes,
            counterparties,
            numbering,
            directory,
            transferApply,
            transferPort,
        ),
        transferApply,
        transferRead: new TerritoryTransferReadService(connection, read),
        targets: new TerritoryTransferTargetsService(connection),
        port,
        state,
        reset: async () => {
            await dataSource.query(
                'TRUNCATE "administrator", "employee_manager", "territory_control", "counterparty_group_erp", "territory_member", "territory_assignee", "territory_transfer_request", "territory", "sales_channel", "counterparty", "department" RESTART IDENTITY CASCADE',
            );
            state.scope = { kind: 'all', administratorId: '1' };
            state.visible = null;
            state.departments = new Map();
            state.teams.clear();
            state.teamErpIds.clear();
            state.realHierarchy = false;
            state.notAssignees.clear();
            state.erpIds = new Map([
                ['1', 'erp-1'],
                ['2', 'erp-2'],
            ]);
            port.enqueued.length = 0;
            port.cancelled.length = 0;
        },
        counterparty: (isActive, departmentId, groupErpId = 'grp-1', managerId) => {
            sequence += 1;
            return dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: `Legal ${sequence}`,
                    shortName: `Short ${sequence}`,
                    isActive,
                    departmentId: departmentId ?? null,
                    managerErpId: managerId ? `erp-${managerId}` : null,
                    erpGroupLabel: groupErpId,
                } as never),
            );
        },
        watch: async (groupErpId, channelName) => {
            const channel = await channelOf(channelName);
            const groups = dataSource.getRepository(CounterpartyGroupErp);
            if (!(await groups.findOneBy({ erpId: groupErpId }))) {
                await groups.save(
                    Object.assign(new CounterpartyGroupErp(), {
                        erpId: groupErpId,
                        name: `Group ${groupErpId}`,
                    }),
                );
            }
            await dataSource
                .getRepository(TerritoryControl)
                .save(new TerritoryControl({ groupErpId, channelId: Number(channel.id) }));
        },
        channel: async (name, active = true) => {
            const channel = await channelOf(name);
            if (channel.active === active) return channel;
            channel.active = active;
            return dataSource.getRepository(SalesChannel).save(channel);
        },
        territory: async (name, departmentErpId, channelName, headId = '1') => {
            const channel = await channelOf(channelName);
            return dataSource.getRepository(Territory).save(
                new Territory({
                    name,
                    departmentErpId,
                    channelId: Number(channel.id),
                    headAdministratorId: headId,
                }),
            );
        },
    };
}
