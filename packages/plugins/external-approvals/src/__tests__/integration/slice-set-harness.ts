import { afterAll, beforeAll, beforeEach, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, type RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    SalesSliceSet,
    SalesSliceSetApproval,
    SliceSetApprovalService,
    SliceSetApprovalDecisionService,
    SliceSetApprovalRequestPort,
} from '@mivend/plugin-sales-planning';

import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import type { ApprovalsClient } from '../../approvals.client';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalSliceSetRequest } from '../../entities/external-slice-set-request.entity';
import { SliceSubjectSourcesService } from '@mivend/plugin-sales-planning';
import { SliceSetContentsService } from '../../slice-set/slice-set-contents.service';
import { SliceSetFactsService } from '../../slice-set/slice-set-facts.service';
import { SliceSetRequestService } from '../../slice-set/slice-set-request.service';
import { SliceSetResultHandler } from '../../slice-set/slice-set-result.handler';
import { SliceSetSenderService } from '../../slice-set/slice-set-sender.service';
import { approvalEvent } from '../fixtures/approval-event';

export const ctx = { activeUserId: 1 } as RequestContext;
const ENTITIES = [
    SalesSliceSet,
    SalesSliceSetApproval,
    SliceSetApprovalService,
    ExternalSliceSetRequest,
    ExternalApprovalResult,
];

export interface SliceSetHarness {
    dataSource: DataSource;
    service: SliceSetApprovalService;
    results: SliceSetResultHandler;
    sender: SliceSetSenderService;
    createApproval: ReturnType<typeof vi.fn>;
    seedSet(status?: string, dimension?: string): Promise<number>;
    one<T>(sql: string, params?: unknown[]): Promise<T>;
    message(over?: Parameters<typeof approvalEvent>[0]): Promise<string>;
}

export function useSliceSetHarness(name: string): SliceSetHarness {
    const { schema, extra } = testSchemaOptions(name);
    const h = { createApproval: vi.fn() } as unknown as SliceSetHarness;
    let sequence = 0;

    beforeAll(async () => {
        setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
        await createTestSchema(schema);
        h.dataSource = new DataSource({
            type: 'postgres',
            ...testDataSourceConnectionOptions(),
            schema,
            extra,
            entities: ENTITIES,
            synchronize: true,
        });
        await h.dataSource.initialize();
        for (const table of [
            `administrator (id serial PRIMARY KEY, "customFieldsErpid" varchar)`,
            `sales_slice_set_member (id serial PRIMARY KEY, "setId" int, "subjectId" varchar, "validFrom" date, "validTo" date)`,
            `sales_slice_set_rule (id serial PRIMARY KEY, "setId" int, exclude boolean, filter jsonb, "validFrom" date, "validTo" date)`,
            `manufacturer (id serial PRIMARY KEY, "externalId" varchar, name varchar, "isActive" boolean)`,
        ]) {
            await h.dataSource.query(`CREATE TABLE ${table}`);
        }
        const connection = createTestConnection(h.dataSource);
        const port = new SliceSetApprovalRequestPort();
        new SliceSetRequestService(
            connection,
            new SliceSetFactsService(
                connection,
                new SliceSetContentsService(connection, new SliceSubjectSourcesService(connection)),
            ),
            port,
            {
                instanceType: 'central',
                sourceId: 'mivend',
                managerPublicUrl: 'https://manager.example.com',
            },
        ).onApplicationBootstrap();
        const decisions = new SliceSetApprovalDecisionService(connection);
        h.service = new SliceSetApprovalService(
            connection,
            { findOneByUserId: async () => ({ id: 1 }) } as never,
            { next: async () => String(++sequence).padStart(10, '0') } as never,
            port,
        );
        h.results = new SliceSetResultHandler(connection, decisions);
        h.sender = new SliceSetSenderService(
            connection,
            { createApproval: h.createApproval } as unknown as ApprovalsClient,
            decisions,
            { create: async () => ctx } as never,
        );
    });

    afterAll(async () => {
        await h.dataSource.destroy();
        await dropTestSchema(schema);
    });

    beforeEach(async () => {
        h.createApproval.mockReset();
        await h.dataSource.query(
            `TRUNCATE sales_slice_set, sales_slice_set_approval, external_slice_set_request,
             external_approval_result, administrator, sales_slice_set_member, sales_slice_set_rule, manufacturer RESTART IDENTITY`,
        );
        await h.dataSource.query(
            `INSERT INTO administrator ("customFieldsErpid") VALUES ('head-1')`,
        );
    });

    h.one = async <T>(sql: string, params: unknown[] = []) =>
        (await h.dataSource.query(sql, params))[0] as T;

    h.seedSet = async (status = 'draft', dimension = 'brand') =>
        (
            await h.one<{ id: number }>(
                `INSERT INTO sales_slice_set (uuid, code, name, dimension, status)
                 VALUES (gen_random_uuid(), 'focus-' || $2 || 's', 'Focus brands', $2, $1) RETURNING id`,
                [status, dimension],
            )
        ).id;

    h.message = async (over = {}) => {
        const row = await h.one<{ documentUuid: string; documentVersion: number; key: string }>(
            `SELECT "documentUuid", "documentVersion", "idempotencyKey" AS key
               FROM external_slice_set_request ORDER BY id DESC LIMIT 1`,
        );
        return JSON.stringify(
            approvalEvent({
                entityId: row.documentUuid,
                entityVersion: row.documentVersion,
                causationId: row.key,
                ...over,
            }),
        );
    };

    return h;
}
