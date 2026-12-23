import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    RebateAgreementService,
    RebateApprovalPort,
    RebateFactPort,
    RebateApprovalService,
    RebateOverlapApprovalPort,
    RebateOverlapService,
    RebateParticipationApprovalService,
    RebateProgramApprovalPort,
    RebateProgramApprovalService,
    RebateProgramService,
    RebateAgreementContract,
    RebateRecipientChangeService,
    RebateSettlement,
    RebateSettlementAdjustment,
    RebateSettlementApprovalPort,
    RebateSettlementApprovalService,
} from '@mivend/plugin-rebate';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalRebateAgreementApprovalRequest } from '../../entities/external-rebate-agreement-approval-request.entity';
import { RebateAgreementApprovalRequestService } from '../../rebate-agreement/rebate-agreement-request.service';
import { RebateAgreementRequestSenderService } from '../../rebate-agreement/rebate-agreement-request-sender.service';
import { RebateAgreementResultHandler } from '../../rebate-agreement/rebate-agreement-result.handler';
import { RebateDocuments } from '../../rebate-agreement/rebate-document';
import { RebateOverlapApprovalRequestService } from '../../rebate-agreement/rebate-overlap-request.service';
import { RebateProgramApprovalRequestService } from '../../rebate-agreement/rebate-program-request.service';
import { RebateSettlementApprovalRequestService } from '../../rebate-agreement/rebate-settlement-request.service';
import { approvalEvent } from '../fixtures/approval-event';

export const ctx = testRequestContext as unknown as RequestContext;
export const PARTNER = '33333333-3333-4333-8333-333333333333';
export const TEMPLATE = '44444444-4444-4444-8444-444444444444';

const ENTITIES = [
    ExternalRebateAgreementApprovalRequest,
    ExternalApprovalResult,
    RebateAgreementContract,
    RebateSettlement,
    RebateSettlementAdjustment,
];

export interface RebateHarness {
    connection: TransactionalConnection;
    dataSource: DataSource;
    schema: string;
    approvals: RebateApprovalService;
    programs: RebateProgramApprovalService;
    programRequests: RebateProgramApprovalRequestService;
    overlaps: RebateOverlapService;
    overlapRequests: RebateOverlapApprovalRequestService;
    overlapPort: RebateOverlapApprovalPort;
    documents: RebateDocuments;
    settlements: RebateSettlementApprovalService;
    published: string[];
    agreements: RebateAgreementService;
    results: RebateAgreementResultHandler;
    sender: RebateAgreementRequestSenderService;
    answer: { status: number; body: unknown };
    actor: { erpId: string | null };
    audience: { count: number | null };
}

export async function startRebateHarness(name: string): Promise<RebateHarness> {
    const { schema, extra } = testSchemaOptions(name);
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
    await dataSource.query(`CREATE TABLE partner (id serial primary key, uuid uuid, name varchar)`);
    await dataSource.query(
        `CREATE TABLE contract (id serial primary key, currency varchar, "erpId" varchar, "counterpartyId" varchar, "organizationId" varchar, "isActive" boolean default true, "autoRenewal" boolean default false, "finishedOn" date, "validTo" date, "isCustomerContract" boolean default true, "updatedAt" timestamp default now())`,
    );
    await dataSource.query(
        `CREATE TABLE counterparty (id int primary key, "erpId" varchar, "shortName" varchar)`,
    );
    await dataSource.query(`INSERT INTO counterparty VALUES (1, 'cp-1', 'Office')`);
    await dataSource.query(
        `CREATE TABLE partner_commitment (id serial primary key, uuid uuid, number varchar, "partnerId" int, kind varchar, currency varchar,
            target numeric(18,3), status varchar, "validFrom" date, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "counterpartyId" int DEFAULT 1, "validFrom" date DEFAULT '2020-01-01', "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, key varchar, version int, name varchar, "nameKey" varchar, definition jsonb, status varchar, "allowedRoles" jsonb NOT NULL DEFAULT '[]', "fieldRules" jsonb NOT NULL DEFAULT '[]')`,
    );
    await dataSource.query(
        `CREATE TABLE rebate_overlap_approval (id serial primary key, uuid uuid, number varchar, "partnerUuid" uuid, status varchar, items jsonb, mode varchar, "capPercent" numeric, priority jsonb, currency varchar, "totalPayout" bigint, "approvalRequestId" varchar, "createdByUserId" int, "createdAt" timestamp default now(), "updatedAt" timestamp default now())`,
    );
    await dataSource.query(
        `CREATE TABLE rebate_recipient_change (uuid uuid primary key, "agreementUuid" uuid, "counterpartyId" int, status varchar DEFAULT 'approval', "updatedAt" timestamp)`,
    );
    await dataSource.query(`CREATE TABLE rebate_agreement ("fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, "supersedesUuid" uuid, "commitmentTerms" jsonb, "scaleMethod" varchar not null default 'whole-turnover', "belowFloorAllowed" boolean not null default false, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar unique, version int default 1,
        "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar default 'draft',
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
        "goalPartnerCommitmentUuid" uuid, "goalSnapshotAmount" bigint, "goalAmount" bigint, "approvalRequestId" varchar, "createdByUserId" int,
        "recipientCounterpartyId" int, "updatedAt" timestamp default now())`);
    const connection: TransactionalConnection = createTestConnection(dataSource);
    const actor = { erpId: 'staff-1' as string | null };
    const answer = { status: 201, body: {} as unknown };
    let counter = 0;
    const agreements = new RebateAgreementService(connection, {
        next: async () => `100${String(++counter).padStart(7, '0')}`,
    } as never);
    const port = new RebateApprovalPort();
    const approvals = new RebateApprovalService(
        connection,
        agreements,
        port,
        { getActorErpId: async () => actor.erpId } as never,
        new RebateFactPort(),
        { assertCanFile: async () => undefined, blocksActivation: async () => false } as never,
    );
    new RebateAgreementApprovalRequestService(connection, port, new RebateFactPort(), {
        instanceType: 'central',
        sourceId: 'mivend',
    }).onApplicationBootstrap();
    const audience: { count: number | null } = { count: 12 };
    const programs = new RebateProgramService(connection, {} as never);
    const programPort = new RebateProgramApprovalPort();
    const programApprovals = new RebateProgramApprovalService(
        connection,
        programs,
        programPort,
        {
            getActorErpId: async () => actor.erpId,
        } as never,
        { countPartners: async () => audience.count } as never,
    );
    const published: string[] = [];
    const settlementPort = new RebateSettlementApprovalPort();
    const settlements = new RebateSettlementApprovalService(
        connection,
        {
            publish: async (e: { settlementUuid: string }) => void published.push(e.settlementUuid),
        } as never,
        settlementPort,
        { getActorErpId: async () => actor.erpId } as never,
    );
    new RebateSettlementApprovalRequestService(connection, settlementPort, {
        instanceType: 'central',
        sourceId: 'mivend',
    }).onApplicationBootstrap();
    await dataSource.query(
        `CREATE TABLE rebate_program_participation ("countedFrom" date, "previousExitDate" date, attempt int default 1, "rejoinComment" varchar, id serial primary key, uuid uuid, "programUuid" uuid, "partnerUuid" uuid, status varchar default 'joined', "recipientCounterpartyId" int)`,
    );
    const overlapPort = new RebateOverlapApprovalPort();
    const overlaps = new RebateOverlapService(
        connection,
        {} as never,
        overlapPort,
        {} as never,
        new RebateFactPort(),
    );
    const overlapRequests = new RebateOverlapApprovalRequestService(connection, overlapPort, {
        instanceType: 'central',
        sourceId: 'mivend',
    });
    overlapRequests.onApplicationBootstrap();
    const documents = new RebateDocuments(
        approvals,
        programApprovals,
        settlements,
        overlaps,
        new RebateParticipationApprovalService(connection, new RebateFactPort()),
        new RebateRecipientChangeService(connection, port, {
            getActorErpId: async () => null,
        } as never),
    );
    const programRequests = new RebateProgramApprovalRequestService(
        connection,
        programPort,
        new RebateFactPort(),
        { instanceType: 'central', sourceId: 'mivend' },
    );
    programRequests.onApplicationBootstrap();
    await dataSource.query(`CREATE TABLE applicability_scope (id serial primary key, uuid uuid, "ownerType" varchar,
        "ownerUuid" uuid, purpose varchar, "subjectType" varchar, version int default 1)`);
    await dataSource.query(`CREATE TABLE rebate_program ("belowFloorAllowed" boolean not null default false, "fundingOwnPercent" numeric, "fundingSupplierPercent" numeric, growth jsonb, assortment jsonb, id serial primary key, uuid uuid, number varchar, version int default 1,
        status varchar default 'draft', "templateUuid" uuid, "templateVersion" int, currency varchar, "periodFrom" date, "periodTo" date,
        "settlementInterval" varchar, metric varchar, scale jsonb, "limitPerParticipant" bigint, "limitProgram" bigint,
        "goalKind" varchar, "goalAmount" bigint, "basePeriodFrom" date, "basePeriodTo" date, "zeroBaseAllowed" boolean,
        "budgetPolicy" varchar, "updatedAt" timestamp default now())`);
    return {
        connection,
        dataSource,
        schema,
        approvals,
        programs: programApprovals,
        programRequests,
        overlaps,
        overlapRequests,
        overlapPort,
        audience,
        documents,
        settlements,
        published,
        agreements,
        actor,
        answer,
        results: new RebateAgreementResultHandler(connection, documents),
        sender: new RebateAgreementRequestSenderService(
            connection,
            { createApproval: async () => answer } as never,
            documents,
            { create: async () => ctx } as never,
        ),
    };
}

export const resultFor = (
    uuid: string,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled',
    over = {},
): string =>
    JSON.stringify(
        approvalEvent({
            eventType: outcome === 'cancelled' ? 'approval.cancelled' : 'approval.completed',
            entityId: uuid,
            payload: {
                outcome,
                decisions: [
                    {
                        step: 's1',
                        userId: 'u1',
                        action: 'reject',
                        comment: 'Rate is too high',
                        decidedAt: '2026-01-01T10:00:00Z',
                    },
                ],
            },
            ...over,
        }),
    );

export const TRUNCATE = `TRUNCATE partner, partner_commitment, partner_counterparty, rebate_template, rebate_agreement,
    external_rebate_agreement_approval_request, external_approval_result RESTART IDENTITY CASCADE`;
