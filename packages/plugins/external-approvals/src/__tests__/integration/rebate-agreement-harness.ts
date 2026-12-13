import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    RebateAgreementService,
    RebateApprovalPort,
    RebateApprovalService,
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
import { approvalEvent } from '../fixtures/approval-event';

export const ctx = testRequestContext as unknown as RequestContext;
export const PARTNER = '33333333-3333-4333-8333-333333333333';
export const TEMPLATE = '44444444-4444-4444-8444-444444444444';

const ENTITIES = [ExternalRebateAgreementApprovalRequest, ExternalApprovalResult];

export interface RebateHarness {
    dataSource: DataSource;
    schema: string;
    approvals: RebateApprovalService;
    agreements: RebateAgreementService;
    results: RebateAgreementResultHandler;
    sender: RebateAgreementRequestSenderService;
    answer: { status: number; body: unknown };
    actor: { erpId: string | null };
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
        `CREATE TABLE partner_counterparty (id serial primary key, "partnerId" int, "validTo" date)`,
    );
    await dataSource.query(
        `CREATE TABLE rebate_template (id serial primary key, uuid uuid, key varchar, version int, "nameKey" varchar, definition jsonb, status varchar)`,
    );
    await dataSource.query(`CREATE TABLE rebate_agreement (id serial primary key, uuid uuid, number varchar unique, version int default 1,
        "partnerUuid" uuid, "templateUuid" uuid, "templateVersion" int, currency varchar, status varchar default 'draft',
        "periodFrom" date, "periodTo" date, "settlementInterval" varchar, metric varchar, scale jsonb, "limitAmount" bigint,
        "goalCommitmentUuid" uuid, "goalAmount" bigint, "approvalRequestId" varchar, "createdByUserId" int,
        "updatedAt" timestamp default now())`);
    const connection: TransactionalConnection = createTestConnection(dataSource);
    const actor = { erpId: 'staff-1' as string | null };
    const answer = { status: 201, body: {} as unknown };
    let counter = 0;
    const agreements = new RebateAgreementService(connection, {
        next: async () => `100${String(++counter).padStart(7, '0')}`,
    } as never);
    const port = new RebateApprovalPort();
    const approvals = new RebateApprovalService(connection, agreements, port, {
        getActorErpId: async () => actor.erpId,
    } as never);
    new RebateAgreementApprovalRequestService(connection, port, {
        instanceType: 'central',
        sourceId: 'mivend',
    }).onApplicationBootstrap();
    return {
        dataSource,
        schema,
        approvals,
        agreements,
        actor,
        answer,
        results: new RebateAgreementResultHandler(connection, approvals),
        sender: new RebateAgreementRequestSenderService(
            connection,
            { createApproval: async () => answer } as never,
            approvals,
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

export const TRUNCATE = `TRUNCATE partner, partner_counterparty, rebate_template, rebate_agreement,
    external_rebate_agreement_approval_request, external_approval_result RESTART IDENTITY CASCADE`;
