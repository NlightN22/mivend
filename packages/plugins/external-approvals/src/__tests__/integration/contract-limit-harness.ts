import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy, ForbiddenError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    Contract,
    ContractTypeSetting,
    ContractAmendment,
    ContractAmendmentService,
    Counterparty,
    ContractConsumptionPort,
    ContractEquipmentBlockService,
} from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import {
    ContractLimitApplyService,
    ContractLimitChangeRequest,
    ContractLimitChangeService,
    ContractLimitChangeTarget,
    ContractLimitRequestPort,
    ContractLimitStateService,
    Partner,
    PartnerCounterparty,
} from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import type { TransactionalConnection } from '@vendure/core';

import { ContractLimitApprovalRequestService } from '../../contract-limit/contract-limit-request.service';
import { ContractLimitRequestSenderService } from '../../contract-limit/contract-limit-request-sender.service';
import { ContractLimitResultHandler } from '../../contract-limit/contract-limit-result.handler';
import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalContractLimitApprovalRequest } from '../../entities/external-contract-limit-approval-request.entity';
import { approvalEvent } from '../fixtures/approval-event';
import { ContractRow, AmendmentRow } from './contract-limit-tables';

export const ctx = {
    ...testRequestContext,
    channel: { defaultCurrencyCode: 'RUB' },
} as unknown as RequestContext;

const ENTITIES = [
    ContractTypeSetting,
    Counterparty,
    Partner,
    PartnerCounterparty,
    ContractLimitChangeRequest,
    ContractLimitChangeTarget,
    ExternalContractLimitApprovalRequest,
    ExternalApprovalResult,
];

export interface LimitHarness {
    dataSource: DataSource;
    schema: string;
    connection: TransactionalConnection;
    service: ContractLimitChangeService;
    requests: ContractLimitApprovalRequestService;
    consumption: ContractConsumptionPort;
    results: ContractLimitResultHandler;
    sender: ContractLimitRequestSenderService;
    answer: { status: number; body: unknown };
    published: unknown[];
    actor: { erpId: string | null; writable: boolean };
}

export async function startHarness(name: string): Promise<LimitHarness> {
    const { schema, extra } = testSchemaOptions(name);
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
        extra,
        entities: [...ENTITIES, ContractRow, AmendmentRow],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(`CREATE SEQUENCE mivend_number_seq_contract_limit_change START 1`);
    await dataSource.query(`CREATE SEQUENCE mivend_number_seq_contract_amendment START 1`);
    const base = createTestConnection(dataSource);
    const mapped = new Map<unknown, unknown>([
        [Contract, ContractRow],
        [ContractAmendment, AmendmentRow],
    ]);
    const connection = {
        withTransaction: base.withTransaction.bind(base),
        getRepository: (c: never, entity: unknown) =>
            base.getRepository(c, (mapped.get(entity) ?? entity) as never),
    } as unknown as TransactionalConnection;
    const published: unknown[] = [];
    const eventBus = { publish: (e: unknown) => published.push(e) } as never;
    const actor = { erpId: 'staff-1' as string | null, writable: true };
    const answer = { status: 201, body: {} as unknown };
    const port = new ContractLimitRequestPort();
    const numbering = new NumberingService(connection, { instanceNumberCode: '100' });
    const apply = new ContractLimitApplyService(
        connection,
        new ContractAmendmentService(connection, numbering),
        eventBus,
        new ContractLimitStateService(connection),
    );
    const consumption = new ContractConsumptionPort();
    const requests = new ContractLimitApprovalRequestService(
        connection,
        port,
        {
            forCounterparty: async () => ({
                currentDebt: 100,
                overdueAmount: 0,
                overdueCount: 0,
                oldestOverdueDays: 0,
                turnover12m: 1000,
                averageCheck: 50,
                onTimePaymentShare: null,
                averagePaymentDelayDays: null,
            }),
        } as never,
        new ContractEquipmentBlockService(connection, consumption),
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    requests.onApplicationBootstrap();
    const edits = {
        writableCounterparty: async (_c: unknown, id: string) => {
            const row = await dataSource.getRepository(Counterparty).findOneBy({ id: Number(id) });
            if (!row) throw new Error('Counterparty not found');
            if (!actor.writable) throw new ForbiddenError();
            return row;
        },
    } as never;
    return {
        dataSource,
        schema,
        connection,
        requests,
        consumption,
        answer,
        published,
        actor,
        service: new ContractLimitChangeService(
            connection,
            edits,
            { getActorErpId: async () => actor.erpId } as never,
            new ContractLimitStateService(connection),
            numbering,
            port,
            // Who may file the partner step is judged on real rights in the access tests.
            { describe: async () => null } as never,
        ),
        results: new ContractLimitResultHandler(connection, apply),
        sender: new ContractLimitRequestSenderService(
            connection,
            { createApproval: async () => answer } as never,
            apply,
            { create: async () => ctx } as never,
        ),
    };
}

export async function seedCustomer(
    ds: DataSource,
): Promise<{ counterpartyId: number; main: number; second: number }> {
    const cp = await ds.getRepository(Counterparty).save(
        new Counterparty({
            erpId: 'cp-1',
            legalName: 'Legal 1',
            shortName: 'Short 1',
            isActive: true,
            managerErpId: 'manager-1',
            mainContractId: 'ct-main',
        } as never),
    );
    const insert = async (erpId: string, limit: string, days: number): Promise<number> =>
        (
            await ds.query(
                `INSERT INTO contract ("erpId", number, "counterpartyId", "organizationId", "priceTypeId", "creditLimit", "debtDaysLimit", currency, name, "contractKind", "contractType", "isActive", version)
                 VALUES ($1, $1, $2, 'org-1', 'pt-1', $3, $4, 'RUB', $1, 'k', 't', true, 1) RETURNING id`,
                [erpId, String(cp.id), limit, days],
            )
        )[0].id;
    return {
        counterpartyId: cp.id as number,
        main: await insert('ct-main', '1000', 30),
        second: await insert('ct-second', '500', 14),
    };
}

export const resultFor = (
    uuid: string,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled',
    over = {},
): string => JSON.stringify(approvalEvent({ entityId: uuid, payload: { outcome }, ...over }));

export const newApprovalId = (): string => randomUUID();

export const TRUNCATE = `TRUNCATE contract_limit_change_request, contract_limit_change_target, contract, contract_amendment,
    partner_counterparty, partner, counterparty, external_contract_limit_approval_request, external_approval_result RESTART IDENTITY CASCADE`;
