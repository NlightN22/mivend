import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import {
    Contract,
    ContractAmendment,
    ContractAmendmentService,
    ContractConsumptionPort,
    ContractEquipmentBlockService,
    ContractTypeSetting,
    Counterparty,
} from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import {
    Partner,
    PartnerCounterparty,
    ContractLimitApplyService,
    ContractLimitStateService,
    PartnerCreditApplyService,
    PartnerCreditLevelsService,
    PartnerCreditChangeRequest,
    PartnerCreditChangeService,
    PartnerCreditRequestPort,
    PartnerCreditStateService,
    PartnerStructureLog,
    PartnerStructureLogService,
} from '@mivend/plugin-partners';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalPartnerCreditApprovalRequest } from '../../entities/external-partner-credit-approval-request.entity';
import { PartnerCreditApprovalRequestService } from '../../partner-credit/partner-credit-request.service';
import { PartnerCreditRequestSenderService } from '../../partner-credit/partner-credit-request-sender.service';
import { PartnerCreditResultHandler } from '../../partner-credit/partner-credit-result.handler';
import { AmendmentRow, ContractRow } from './contract-limit-tables';

export const ctx = {
    ...testRequestContext,
    channel: { defaultCurrencyCode: 'RUB' },
} as unknown as RequestContext;

const ENTITIES = [
    ContractTypeSetting,
    Counterparty,
    Partner,
    PartnerCounterparty,
    PartnerCreditChangeRequest,
    PartnerStructureLog,
    ExternalPartnerCreditApprovalRequest,
    ExternalApprovalResult,
];

export interface PartnerCreditHarness {
    dataSource: DataSource;
    schema: string;
    connection: TransactionalConnection;
    service: PartnerCreditChangeService;
    apply: PartnerCreditApplyService;
    requests: PartnerCreditApprovalRequestService;
    consumption: ContractConsumptionPort;
    results: PartnerCreditResultHandler;
    sender: PartnerCreditRequestSenderService;
    answer: { status: number; body: unknown };
    actor: { erpId: string | null; visible: boolean };
    hidden: Set<number>;
    published: unknown[];
}

export async function startPartnerCreditHarness(name: string): Promise<PartnerCreditHarness> {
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
    await dataSource.query(`CREATE SEQUENCE mivend_number_seq_partner_credit_change START 1`);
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
    const hidden = new Set<number>();
    const numbering = new NumberingService(connection, { instanceNumberCode: '100' });
    const levels = new PartnerCreditLevelsService(connection, {
        writableCounterparty: async (_c: unknown, id: number) => {
            if (hidden.has(Number(id))) throw new Error('Counterparty not found');
        },
    } as never);
    const actor = { erpId: 'staff-1' as string | null, visible: true };
    const answer = { status: 201, body: {} as unknown };
    const port = new PartnerCreditRequestPort();
    const scopes = {
        currentAdministratorId: async () => null,
        resolve: async () => ({ all: actor.visible, administratorIds: [] }),
    } as never;
    const states = new PartnerCreditStateService(connection);
    const apply = new PartnerCreditApplyService(
        connection,
        states,
        new PartnerStructureLogService(connection, scopes),
        levels,
        new ContractLimitApplyService(
            connection,
            new ContractAmendmentService(connection, numbering),
            { publish: (e: unknown) => published.push(e) } as never,
            new ContractLimitStateService(connection),
        ),
    );
    const consumption = new ContractConsumptionPort();
    const requests = new PartnerCreditApprovalRequestService(
        connection,
        port,
        new ContractEquipmentBlockService(connection, consumption),
        {
            instanceType: 'central',
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        },
    );
    requests.onApplicationBootstrap();
    return {
        dataSource,
        schema,
        connection,
        requests,
        consumption,
        answer,
        actor,
        hidden,
        published,
        apply,
        service: new PartnerCreditChangeService(
            connection,
            { getActorErpId: async () => actor.erpId } as never,
            scopes,
            states,
            numbering,
            port,
            {
                ownersOf: async (_c: unknown, ids: number[]) => new Map(ids.map(i => [i, null])),
            } as never,
            levels,
        ),
        results: new PartnerCreditResultHandler(connection, apply),
        sender: new PartnerCreditRequestSenderService(
            connection,
            { createApproval: async () => answer } as never,
            apply,
            { create: async () => ctx } as never,
        ),
    };
}

export const TRUNCATE = `TRUNCATE partner_credit_change_request, contract, partner_counterparty, partner, counterparty,
    partner_structure_log, external_partner_credit_approval_request, external_approval_result RESTART IDENTITY CASCADE`;
