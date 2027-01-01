import {
    DataSource,
    EventSubscriber,
    type SelectQueryBuilder,
    type EntitySubscriberInterface,
    type ObjectLiteral,
    type RemoveEvent,
    type UpdateEvent,
} from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    ContactPerson,
    Contract,
    ContractAmendment,
    ContractCommitment,
    ContractTypeSetting,
    Counterparty,
    CounterpartyErp,
    CounterpartyGroupErp,
    CounterpartySite,
    TradingPoint,
    TradingPointNumberSubscriber,
    CounterpartyDeactivationPort,
    type CounterpartyService,
} from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { Partner } from '../../entities/partner.entity';
import { PartnerCommitment } from '../../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../../entities/partner-commitment-part.entity';
import { PartnerCommitmentTransferService } from '../../commitment/partner-commitment-transfer.service';
import { PartnerOwnerAssignment } from '../../entities/partner-owner-assignment.entity';
import { StaffPosition } from '../../entities/staff-position.entity';
import { StaffPositionHolder } from '../../entities/staff-position-holder.entity';
import { PartnerOwnerLookupService } from '../../owner/partner-owner-lookup.service';
import { PartnerOwnerService } from '../../owner/partner-owner.service';
import { StaffPositionService } from '../../owner/staff-position.service';
import { PartnerCounterparty } from '../../entities/partner-counterparty.entity';
import { ContractLimitReconcileLog } from '../../entities/contract-limit-reconcile-log.entity';
import { PartnerCreditChangeRequest } from '../../entities/partner-credit-change-request.entity';
import { PartnerCreditBackfillService } from '../../partner-credit-backfill.service';
import { PartnerCreditInitService } from '../../partner-credit-init.service';
import { PartnerDeactivationService } from '../../empty/partner-deactivation.service';
import { PartnerEmptyPort } from '../../empty/partner-empty.port';
import { PartnerEmptySweepService } from '../../empty/partner-empty-sweep.service';
import { PartnerInactiveLinksService } from '../../partner-inactive-links.service';
import { PartnerInactiveLinksSweepService } from '../../partner-inactive-links-sweep.service';
import { PartnerLinkService } from '../../partner-link.service';
import { PartnerSite } from '../../entities/partner-site.entity';
import { PartnerSiteLinkService } from '../../partner-site-link.service';
import { PartnerMembershipPort } from '../../partner-membership.port';
import { PartnerSiteMoveService } from '../../partner-site-move.service';
import { PartnerSiteReadService } from '../../partner-site-read.service';
import { PartnerSiteRegistryService } from '../../partner-site-registry.service';
import { PartnerReadService } from '../../partner-read.service';
import { PartnerStructureLog } from '../../entities/partner-structure-log.entity';
import { PartnerStructureLogService } from '../../partner-structure-log.service';
import { PartnerStructureService } from '../../partner-structure.service';
import { PartnerScopeService } from '../../partner-scope.service';
import { PartnerCandidateService } from '../../partner-candidate.service';
import { PartnerWriteService } from '../../partner-write.service';
import { PartnerLifecycleMethod } from '../../lifecycle/entities/partner-lifecycle-method.entity';
import { PartnerLifecycleReason } from '../../lifecycle/entities/partner-lifecycle-reason.entity';
import { PartnerLifecycleRecord } from '../../lifecycle/entities/partner-lifecycle-record.entity';
import { PartnerLifecycleState } from '../../lifecycle/entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from '../../lifecycle/entities/partner-lifecycle-transition.entity';
import { LifecycleApplyService } from '../../lifecycle/lifecycle-apply.service';
import { LifecycleReadService } from '../../lifecycle/lifecycle-read.service';
import { LifecycleRecordService } from '../../lifecycle/lifecycle-record.service';
import { PartnerBlock } from '../../risk/entities/partner-block.entity';
import { PartnerRiskEvent } from '../../risk/entities/partner-risk-event.entity';
import { PartnerRiskRule } from '../../risk/entities/partner-risk-rule.entity';
import { PartnerRiskState } from '../../risk/entities/partner-risk-state.entity';

const ENTITIES = [
    Contract,
    ContractAmendment,
    ContractCommitment,
    PartnerCommitment,
    PartnerCommitmentPart,
    PartnerCreditChangeRequest,
    ContractLimitReconcileLog,
    ContractTypeSetting,
    Partner,
    PartnerCounterparty,
    PartnerSite,
    PartnerStructureLog,
    PartnerOwnerAssignment,
    StaffPosition,
    PartnerLifecycleMethod,
    PartnerLifecycleReason,
    PartnerLifecycleState,
    PartnerLifecycleTransition,
    PartnerLifecycleRecord,
    StaffPositionHolder,
    PartnerRiskState,
    PartnerRiskEvent,
    PartnerRiskRule,
    PartnerBlock,
    Counterparty,
    CounterpartyErp,
    CounterpartyGroupErp,
    CounterpartySite,
    TradingPoint,
    ContactPerson,
];

export const POPULATION_GROUP = 'group-root';

export interface JournalEvent {
    kind: 'update' | 'remove';
    entity: string;
    hasDatabaseEntity: boolean;
    updatedColumns: string[];
}

// Records what the change journal subscriber would receive for partner rows.
export const journalEvents: JournalEvent[] = [];
const record = (
    kind: JournalEvent['kind'],
    event: UpdateEvent<ObjectLiteral> | RemoveEvent<ObjectLiteral>,
): void => {
    journalEvents.push({
        kind,
        entity: event.metadata.name,
        hasDatabaseEntity: !!event.databaseEntity,
        updatedColumns:
            'updatedColumns' in event ? event.updatedColumns.map(c => c.propertyName) : [],
    });
};
@EventSubscriber()
class JournalRecorder implements EntitySubscriberInterface {
    afterUpdate(event: UpdateEvent<ObjectLiteral>): void {
        record('update', event);
    }
    afterRemove(event: RemoveEvent<ObjectLiteral>): void {
        record('remove', event);
    }
}

export interface PartnerFixture {
    membership: PartnerMembershipPort;
    schema: string;
    dataSource: DataSource;
    ctx: RequestContext;
    state: {
        scope: { kind: string; administratorId?: number; teamManagerIds?: string[] };
        counterpartyScope?: { kind: string };
        hiddenCounterparties: number[];
        unwritableCounterparties: number[];
    };
    read: PartnerReadService;
    counterpartyService: CounterpartyService;
    write: PartnerWriteService;
    candidates: PartnerCandidateService;
    links: PartnerLinkService;
    siteLinks: PartnerSiteLinkService;
    siteRead: PartnerSiteReadService;
    siteRegistry: PartnerSiteRegistryService;
    site: (counterpartyId: number, over?: Partial<TradingPoint>) => Promise<TradingPoint>;
    structure: PartnerStructureService;
    log: PartnerStructureLogService;
    credit: PartnerCreditInitService;
    creditBackfill: PartnerCreditBackfillService;
    inactiveLinks: PartnerInactiveLinksService;
    inactiveSweep: PartnerInactiveLinksSweepService;
    emptyPort: PartnerEmptyPort;
    partnerDeactivation: PartnerDeactivationService;
    emptySweep: PartnerEmptySweepService;
    deactivation: CounterpartyDeactivationPort;
    lifecycleApply: LifecycleApplyService;
    lifecycleRead: LifecycleReadService;
    lifecycleRecord: LifecycleRecordService;
    scopes: PartnerScopeService;
    owners: PartnerOwnerService;
    lookup: PartnerOwnerLookupService;
    accessScope: never;
    connection: ReturnType<typeof createTestConnection>;
    numbering: never;
    counterparty: (name: string) => Promise<number>;
    bulkCounterparties: (count: number, inn: string | null) => Promise<number[]>;
    reset: () => Promise<void>;
}

export async function createPartnerFixture(tag: string): Promise<PartnerFixture> {
    const { schema, extra } = testSchemaOptions(tag);
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    const dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra: { ...extra, application_name: schema },
        entities: ENTITIES,
        subscribers: [JournalRecorder, TradingPointNumberSubscriber],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "administrator" ("id" integer PRIMARY KEY, "firstName" varchar NOT NULL DEFAULT '', "lastName" varchar NOT NULL DEFAULT '', "deletedAt" timestamp, "userId" integer);
         CREATE TABLE "territory" ("id" integer PRIMARY KEY, "headAdministratorId" varchar NOT NULL, "name" varchar NOT NULL DEFAULT '');
         CREATE TABLE "territory_assignee" ("id" serial PRIMARY KEY, "territoryId" integer NOT NULL, "administratorId" varchar NOT NULL, "validFrom" date NOT NULL, "validTo" date);
         CREATE TABLE "partner_territory_member" ("id" serial PRIMARY KEY, "partnerId" integer NOT NULL, "territoryId" integer NOT NULL, "channelId" integer NOT NULL DEFAULT 1, "kind" varchar NOT NULL DEFAULT 'primary', "validFrom" date NOT NULL, "validTo" date);
         CREATE TABLE "settlement_balance" ("id" serial PRIMARY KEY, "counterpartyId" varchar, "closingBalance" bigint NOT NULL, "currency" varchar NOT NULL, "isDeleted" boolean NOT NULL DEFAULT false);
         CREATE TABLE "settlement_turnover_daily" ("counterpartyErpId" varchar NOT NULL, "day" date NOT NULL, "currency" varchar NOT NULL, "turnoverMinor" bigint NOT NULL, "saleDocuments" integer NOT NULL DEFAULT 0);
         CREATE SEQUENCE "partner_test_number";
         CREATE SEQUENCE "mivend_number_seq_site";
         INSERT INTO "administrator" ("id", "firstName") SELECT g, 'Admin ' || g FROM generate_series(1, 12) g`,
    );
    const base = createTestConnection(dataSource, { lockScope: schema });
    // The transaction context keeps the caller's session, as Vendure's own does.
    const connection = {
        ...base,
        withTransaction: (ctx: object, work: (tx: object) => Promise<unknown>) =>
            base.withTransaction(ctx as RequestContext, tx => work({ ...ctx, ...tx })),
    } as unknown as typeof base;
    const state: PartnerFixture['state'] = {
        scope: { kind: 'all' },
        hiddenCounterparties: [],
        unwritableCounterparties: [],
    };
    const accessScope = {
        resolvePartnerScope: async () => state.scope,
        resolveCounterpartyScope: async () => state.counterpartyScope ?? state.scope,
        assertCounterpartyWritable: async (_ctx: unknown, row: { id: number }) => {
            if (state.unwritableCounterparties.includes(row.id)) throw new ForbiddenError();
        },
    };
    const administrators = {
        findOneByUserId: async () => ({ id: state.scope.administratorId ?? 1 }),
    } as never;
    const hierarchy = {
        team: async (_ctx: unknown, id: number | string) => ({
            administratorIds: [String(id), ...(state.scope.teamManagerIds ?? [])],
            erpIds: [],
        }),
    } as never;
    const lookup = new PartnerOwnerLookupService(connection);
    const scopes = new PartnerScopeService(accessScope as never, administrators, hierarchy, lookup);
    const log = new PartnerStructureLogService(connection, scopes);
    const owners = new PartnerOwnerService(
        connection,
        scopes,
        new StaffPositionService(connection),
        lookup,
        log,
    );
    const numbering = {
        next: async () => {
            const [{ n }] = await dataSource.query(`SELECT nextval('partner_test_number') AS n`);
            return `1${String(n).padStart(7, '0')}`;
        },
    } as never;
    const visibleQb = (): SelectQueryBuilder<Counterparty> => {
        const qb = dataSource.getRepository(Counterparty).createQueryBuilder('c');
        return state.hiddenCounterparties.length
            ? qb.where('c.id NOT IN (:...hidden)', { hidden: state.hiddenCounterparties })
            : qb;
    };
    const counterparties = {
        findOneVisible: async (_ctx: unknown, id: number) =>
            visibleQb().andWhere('c.id = :id', { id }).getOne(),
        visibleFilteredQb: async () => visibleQb(),
        visibleIdsSql: async () => {
            if (!state.hiddenCounterparties.length) return null;
            const qb = visibleQb().select('CAST(c.id AS text)').orderBy();
            return { sql: qb.getQuery(), params: qb.getParameters() };
        },
    } as unknown as CounterpartyService;
    const ctx = {
        ...testRequestContext,
        channel: { defaultCurrencyCode: 'USD' },
        activeUserId: 1,
        userHasPermissions: () => true,
    } as unknown as RequestContext;
    let sequence = 0;
    const partnerDeactivation = new PartnerDeactivationService(connection, log);
    const links = new PartnerLinkService(connection, scopes, counterparties, partnerDeactivation);
    const emptyPort = new PartnerEmptyPort();
    const membership = new PartnerMembershipPort();
    const deactivation = new CounterpartyDeactivationPort();
    const inactiveLinks = new PartnerInactiveLinksService(
        connection,
        links,
        log,
        deactivation,
        emptyPort,
    );
    const read = new PartnerReadService(connection, scopes, counterparties, lookup);
    const credit = new PartnerCreditInitService(connection, log);
    const siteLinks = new PartnerSiteLinkService(connection, scopes, counterparties, links);
    const siteRead = new PartnerSiteReadService(read, counterparties, scopes);
    const siteRegistry = new PartnerSiteRegistryService(
        connection,
        siteRead,
        scopes,
        read,
        counterparties,
    );
    return {
        schema,
        dataSource,
        ctx,
        state,
        read,
        counterpartyService: counterparties,
        siteLinks,
        siteRead,
        siteRegistry,
        site: (counterpartyId, over = {}) =>
            dataSource.getRepository(TradingPoint).save(
                new TradingPoint({
                    erpId: `site-${++sequence}`,
                    counterpartyId: String(counterpartyId),
                    name: `Site ${sequence}`,
                    address: 'Main street 1',
                    latitude: 10,
                    longitude: 20,
                    ...over,
                } as never),
            ),
        write: new PartnerWriteService(
            connection,
            numbering,
            scopes,
            owners,
            links,
            counterparties,
            siteLinks,
            credit,
        ),
        candidates: new PartnerCandidateService(scopes, {
            visibleFilteredQb: async () => visibleQb(),
        } as unknown as CounterpartyService),
        links,
        log,
        credit,
        creditBackfill: new PartnerCreditBackfillService(connection, scopes, credit),
        inactiveLinks,
        inactiveSweep: new PartnerInactiveLinksSweepService(connection, scopes, inactiveLinks),
        emptyPort,
        partnerDeactivation,
        emptySweep: new PartnerEmptySweepService(connection, scopes, emptyPort),
        deactivation,
        structure: new PartnerStructureService(
            connection,
            numbering,
            scopes,
            owners,
            links,
            counterparties,
            log,
            new PartnerSiteMoveService(connection),
            membership,
            new PartnerCommitmentTransferService(connection, numbering),
        ),
        membership,
        lifecycleApply: new LifecycleApplyService(connection),
        lifecycleRead: new LifecycleReadService(connection, read, scopes),
        lifecycleRecord: new LifecycleRecordService(connection, scopes),
        scopes,
        owners,
        lookup,
        accessScope: accessScope as never,
        connection,
        numbering,
        counterparty: async name => {
            sequence += 1;
            const saved = await dataSource.getRepository(Counterparty).save(
                new Counterparty({
                    erpId: `cp-${sequence}`,
                    legalName: name,
                    shortName: name,
                    inn: `770000${String(sequence).padStart(4, '0')}`,
                    erpGroupLabel: POPULATION_GROUP,
                } as never),
            );
            return saved.id as number;
        },
        bulkCounterparties: async (count, inn) => {
            const columns = (
                await dataSource.query(
                    `SELECT column_name AS name FROM information_schema.columns
                     WHERE table_schema = current_schema() AND table_name = 'counterparty'
                       AND column_name NOT IN ('id', 'erpId', 'inn')`,
                )
            ).map((c: { name: string }) => `"${c.name}"`);
            const template = await dataSource.getRepository(Counterparty).findOneByOrFail({});
            const list = columns.join(', ');
            const rows: Array<{ id: number }> = await dataSource.query(
                `INSERT INTO counterparty ("erpId", "inn", ${list})
                 SELECT 'bulk-' || g || '-' || $3::text,
                        COALESCE($2::text, '78' || lpad(g::text, 6, '0') || lpad($3::text, 2, '0')), ${list}
                 FROM counterparty, generate_series(1, $1) g WHERE id = $4 RETURNING id`,
                [count, inn, ++sequence, template.id],
            );
            return rows.map(r => r.id).sort((a, b) => a - b);
        },
        reset: async () => {
            state.scope = { kind: 'all' };
            state.counterpartyScope = undefined;
            state.hiddenCounterparties = [];
            state.unwritableCounterparties = [];
            journalEvents.length = 0;
            await dataSource.query(
                'TRUNCATE "partner_credit_change_request", "contract", "contract_amendment", "contract_commitment", "contract_limit_reconcile_log", "partner_commitment", "partner_commitment_part", "partner_structure_log", "partner_site", "counterparty_site", "partner_counterparty", "partner_lifecycle_record", "partner_lifecycle_transition", "partner_lifecycle_state", "partner_lifecycle_reason", "partner_lifecycle_method", "partner_owner_assignment", "staff_position", "partner_territory_member", "settlement_balance", "settlement_turnover_daily", "territory_assignee", "territory", "partner", "trading_point", "counterparty", "counterparty_group_erp" RESTART IDENTITY CASCADE',
            );
            await dataSource.query(
                `INSERT INTO counterparty_group_erp ("erpId", "name") VALUES ('${POPULATION_GROUP}', 'root')`,
            );
        },
    };
}
