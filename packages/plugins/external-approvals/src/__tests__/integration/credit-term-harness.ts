import { randomUUID } from 'node:crypto';
import { NumberingService } from '@mivend/plugin-numbering';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    Counterparty,
    CreditTermApplyService,
    CreditTermRequest,
    CreditTermRequestPort,
    CreditTermService,
} from '@mivend/plugin-counterparty';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { CreditTermApprovalRequestService } from '../../credit-term/credit-term-request.service';
import { CreditTermRequestSenderService } from '../../credit-term/credit-term-request-sender.service';
import { CreditTermResultHandler } from '../../credit-term/credit-term-result.handler';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalCreditTermApprovalRequest } from '../../entities/external-credit-term-approval-request.entity';
import { approvalEvent } from '../fixtures/approval-event';

export const ctx = testRequestContext;
const staffCtx = { userHasPermissions: () => true } as unknown as RequestContext;

export interface TermHarness {
    dataSource: DataSource;
    schema: string;
    terms: CreditTermService;
    requests: CreditTermApprovalRequestService;
    results: CreditTermResultHandler;
    sender: CreditTermRequestSenderService;
    answer: { status: number; body: unknown };
    hooks: { beforeAnswer: (() => Promise<void>) | null };
    published: unknown[];
    actor: { erpId: string | null };
}

const ENTITIES = [
    Counterparty,
    CreditTermRequest,
    ExternalCreditTermApprovalRequest,
    ExternalApprovalResult,
];

export async function startHarness(schemaName: string): Promise<TermHarness> {
    const { schema, extra } = testSchemaOptions(schemaName);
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
    await dataSource.query(`CREATE SEQUENCE mivend_number_seq_credit_term_request START 1`);
    await dataSource.query(
        `CREATE TABLE channel (id serial PRIMARY KEY, "defaultCurrencyCode" varchar NOT NULL)`,
    );
    const connection = createTestConnection(dataSource);
    const published: unknown[] = [];
    const apply = new CreditTermApplyService(connection, {
        publish: (event: unknown) => published.push(event),
    } as never);
    const port = new CreditTermRequestPort();
    const requests = new CreditTermApprovalRequestService(
        connection,
        port,
        { pictureFor: async () => ({ days: 12, amountKopecks: 30_000, documents: null }) } as never,
        { instanceType: 'central', sourceId: 'mivend' },
    );
    requests.onApplicationBootstrap();
    const actor = { erpId: 'staff-1' as string | null };
    const found = (_ctx: unknown, erpId: string): Promise<Counterparty | null> =>
        dataSource.getRepository(Counterparty).findOneBy({ erpId });
    const answer = { status: 201, body: {} as unknown };
    const hooks = { beforeAnswer: null as (() => Promise<void>) | null };
    return {
        dataSource,
        schema,
        requests,
        answer,
        hooks,
        published,
        actor,
        terms: new CreditTermService(
            connection,
            {
                findByErpId: found,
                findOneVisible: async (_c: unknown, id: number) =>
                    dataSource.getRepository(Counterparty).findOneBy({ id }),
            } as never,
            { getActorErpId: async () => actor.erpId } as never,
            {} as never,
            apply,
            port,
            new NumberingService(connection, { instanceNumberCode: '100' }),
        ),
        results: new CreditTermResultHandler(connection, apply),
        sender: new CreditTermRequestSenderService(
            connection,
            {
                createApproval: async () => {
                    await hooks.beforeAnswer?.();
                    return answer;
                },
            } as never,
            apply,
            { create: async () => ctx } as never,
        ),
    };
}

export async function seedCounterparty(
    ds: DataSource,
    over: Record<string, unknown> = {},
): Promise<void> {
    await ds.query(`INSERT INTO channel ("defaultCurrencyCode") VALUES ('RUB')`);
    await ds.getRepository(Counterparty).save(
        new Counterparty({
            erpId: 'cp-1',
            legalName: 'Legal 1',
            shortName: 'Short 1',
            isActive: true,
            paymentDelayDays: 14,
            managerErpId: 'manager-1',
            ...over,
        } as never),
    );
}

export const termInput = (over = {}): Record<string, unknown> => ({
    counterpartyErpId: 'cp-1',
    requestedExtraDays: 10,
    requestedAmount: 5000,
    justification: 'A large order on a longer term',
    ...over,
});

export const resultFor = (
    uuid: string,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled',
    over = {},
): string => JSON.stringify(approvalEvent({ entityId: uuid, payload: { outcome }, ...over }));

export const newApprovalId = (): string => randomUUID();

export interface Filed {
    requestId: number;
    uuid: string;
}

export async function fileTerm(h: TermHarness, over: Record<string, unknown> = {}): Promise<Filed> {
    await h.terms.requestExtension(staffCtx, termInput(over) as never);
    const [row] = await h.dataSource.query(
        `SELECT id, uuid FROM credit_term_request ORDER BY id DESC LIMIT 1`,
    );
    return { requestId: row.id, uuid: row.uuid };
}

export const TRUNCATE = `TRUNCATE credit_term_request, counterparty, channel,
    external_credit_term_approval_request, external_approval_result RESTART IDENTITY CASCADE`;
