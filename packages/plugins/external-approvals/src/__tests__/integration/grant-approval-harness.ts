import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import {
    DiscountGrant,
    DiscountGrantApplyService,
    DiscountGrantDraftService,
    GrantBenefitService,
    DiscountGrantRequest,
    DiscountGrantWorkRequestService,
    DiscountRegistryEntry,
    DiscountRegistryService,
    DiscountRule,
    DiscountRuleService,
    GrantFloorLine,
    GrantRequestPort,
    SpecialTermsCapCheck,
    SpecialTermsCapService,
    SpecialTermsLimitRow,
    SpecialTermsLimitService,
} from '@mivend/plugin-price-entry';
import {
    createTestConnection,
    createTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { ExternalApprovalResult } from '../../entities/external-approval-result.entity';
import { ExternalGrantApprovalRequest } from '../../entities/external-grant-approval-request.entity';
import { GrantApprovalRequestService } from '../../grant/grant-approval-request.service';
import { GrantFactsService } from '../../grant/grant-facts.service';
import { GrantRequestSenderService } from '../../grant/grant-request-sender.service';
import { GrantResultHandler } from '../../grant/grant-result.handler';
import { approvalEvent } from '../fixtures/approval-event';

export const ctx = {
    ...testRequestContext,
    channel: { defaultCurrencyCode: 'RUB' },
} as unknown as typeof testRequestContext;

export interface GrantHarness {
    dataSource: DataSource;
    schema: string;
    requests: GrantApprovalRequestService;
    work: DiscountGrantWorkRequestService;
    drafts: DiscountGrantDraftService;
    caps: SpecialTermsCapService;
    limits: SpecialTermsLimitService;
    // The policy consequence of the cap check; `block` is the default of the real check.
    capPolicy: { consequence: 'block' | 'warn' };
    // Who is saving a draft; tests switch the administrator to check ownership.
    actor: { administratorId: string };
    results: GrantResultHandler;
    apply: DiscountGrantApplyService;
    answer: { status: number; body: unknown };
    hooks: { beforeAnswer: (() => Promise<void>) | null };
    // What the below-floor scan returns for a grant that asks for it; null means the scan finds nothing to plan.
    floor: { lines: unknown[] | null };
    sender: GrantRequestSenderService;
    // What the special-terms economics answers: unreadable by default.
    economics: { answer: { available: boolean; lines: Array<{ currency: string; cost: string }> } };
}

const ENTITIES = [
    Counterparty,
    DiscountRule,
    DiscountGrant,
    GrantFloorLine,
    DiscountGrantRequest,
    DiscountRegistryEntry,
    ExternalGrantApprovalRequest,
    ExternalApprovalResult,
    Partner,
    PartnerCounterparty,
    SpecialTermsLimitRow,
];

export async function startHarness(schemaName: string): Promise<GrantHarness> {
    const { schema, extra } = testSchemaOptions(schemaName);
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
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    // A transaction context keeps the caller's rights, as Vendure's does.
    const open = connection.withTransaction.bind(connection) as (
        c: unknown,
        work: (tx: object) => Promise<unknown>,
    ) => Promise<unknown>;
    Object.assign(connection, {
        withTransaction: (c: object, work: (tx: unknown) => Promise<unknown>) =>
            open(c, tx => work(Object.assign(Object.create(c), tx))),
    });
    let sequence = 1000;
    const numbering = { next: async () => String(++sequence) } as never;
    const registry = new DiscountRegistryService(connection, numbering);
    const apply = new DiscountGrantApplyService(
        connection,
        new DiscountRuleService(connection, registry),
        registry,
    );
    const port = new GrantRequestPort();
    const economics = {
        answer: { available: false, lines: [] as Array<{ currency: string; cost: string }> },
    };
    const facts = new GrantFactsService(connection, {
        estimate: async () => economics.answer,
    } as never);
    const requests = new GrantApprovalRequestService(connection, port, facts, {
        instanceType: 'central',
        sourceId: 'mivend',
        managerPublicUrl: 'https://manager.example.com',
    });
    requests.onApplicationBootstrap();
    const answer = { status: 201, body: {} as unknown };
    const hooks = { beforeAnswer: null as (() => Promise<void>) | null };
    const floor = { lines: null as unknown[] | null };
    const limits = new SpecialTermsLimitService(connection);
    const capPolicy = { consequence: 'block' as 'block' | 'warn' };
    const capCheck = new SpecialTermsCapCheck(null as never);
    const caps = new SpecialTermsCapService(
        actorScope('staff-1') as never,
        {
            evaluate: async (_c: unknown, _t: unknown, subject: never) => ({
                findings: capCheck.evaluate(subject).map(f => ({
                    ...f,
                    checkCode: 'manager.special-terms-cap-exceeded',
                    consequence: capPolicy.consequence,
                })),
            }),
        } as never,
        limits,
    );
    await dataSource.getRepository(SpecialTermsLimitRow).save([
        { code: 'percent-cap.none', value: 5 },
        { code: 'percent-cap.own', value: 7 },
        { code: 'max-months', value: 3 },
    ]);
    const harness = {
        dataSource,
        caps,
        limits,
        capPolicy,
        schema,
        requests,
        apply,
        answer,
        hooks,
        floor,
        economics,
        actor: { administratorId: '41' },
        drafts: null as unknown as DiscountGrantDraftService,
        work: new DiscountGrantWorkRequestService(
            connection,
            actorScope('staff-1') as never,
            numbering,
            registry,
            port,
            { evaluate: async () => ({ findings: [], strongestConsequence: null }) } as never,
            {
                plan: async (_c: unknown, input: { allowsBelowFloor?: boolean }) =>
                    input.allowsBelowFloor ? floor.lines : null,
            } as never,
            new GrantBenefitService(connection, {} as never),
            caps,
        ),
        results: new GrantResultHandler(connection, apply),
        sender: new GrantRequestSenderService(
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
    harness.drafts = new DiscountGrantDraftService(
        connection,
        {
            getActorErpId: async () => 'staff-1',
            getActorAdministrator: async () => ({
                id: harness.actor.administratorId,
                name: 'Maria Manager',
            }),
        } as never,
        numbering,
        registry,
        port,
        harness.work,
        new GrantBenefitService(connection, {} as never),
        {
            apply: async (_c: unknown, _k: unknown, input: object) => ({
                ...input,
                template: null,
            }),
        } as never,
        harness.caps,
        { assertCanFile: async () => undefined } as never,
    );
    return harness;
}

export async function seedCounterparties(ds: DataSource, count = 2): Promise<string[]> {
    const saved = await ds.getRepository(Counterparty).save(
        Array.from(
            { length: count },
            (_, i) =>
                new Counterparty({
                    erpId: `cp-${i + 1}`,
                    legalName: `Legal ${i + 1}`,
                    shortName: `Short ${i + 1}`,
                    isActive: true,
                } as never),
        ),
    );
    return saved.map(c => String(c.id));
}

const DAY = 24 * 60 * 60 * 1000;

// A period of two months from today, inside the 3-month cap of the seeded limit rows.
export const grantInput = (counterpartyIds: string[], over = {}) => ({
    priceTypeCode: 'WHOLESALE',
    facetCode: 'brand',
    facetValueCode: 'acme',
    percent: 7,
    commitmentLevel: 'own',
    validFrom: new Date(Date.now() - DAY).toISOString(),
    validTo: new Date(Date.now() + 60 * DAY).toISOString(),
    justification: 'Volume held steady',
    counterpartyIds,
    ...over,
});

export const resultFor = (
    grantUuid: string,
    outcome: 'approved' | 'rejected' | 'returned' | 'cancelled',
    over = {},
): string => JSON.stringify(approvalEvent({ entityId: grantUuid, payload: { outcome }, ...over }));

export const newApprovalId = (): string => randomUUID();

export interface Filed {
    requestId: number;
    uuid: string;
    ruleErpId: string;
}

export async function fileGrant(
    h: GrantHarness,
    ids: string[],
    over: Record<string, unknown> = {},
    withCtx: typeof ctx = ctx,
): Promise<Filed> {
    await h.work.file(withCtx, grantInput(ids, over) as never, ids);
    const [row] = await h.dataSource.query(
        `SELECT id, uuid, "ruleErpId" FROM discount_grant_request ORDER BY id DESC LIMIT 1`,
    );
    return { requestId: row.id, uuid: row.uuid, ruleErpId: row.ruleErpId };
}

// A promotion for everyone is filed on the marketing path: no counterparties, no commitment level.
export async function fileMarketingGrant(
    h: GrantHarness,
    over: Record<string, unknown> = {},
): Promise<Filed> {
    await h.work.fileRequest(ctx, grantInput([], over) as never, [], true);
    const [row] = await h.dataSource.query(
        `SELECT id, uuid, "ruleErpId" FROM discount_grant_request ORDER BY id DESC LIMIT 1`,
    );
    return { requestId: row.id, uuid: row.uuid, ruleErpId: row.ruleErpId };
}

export const TRUNCATE = `TRUNCATE grant_floor_line, discount_grant_request, discount_registry_entry, discount_grant, discount_rule,
    counterparty, external_grant_approval_request, external_approval_result RESTART IDENTITY CASCADE`;

export function actorScope(erpId: string | null): object {
    return {
        getActorErpId: async () => erpId,
        resolveCounterpartyScope: async () => ({ kind: 'all' }),
        getActorIdentity: async () => ({ roleCodes: ['manager'], branchId: null }),
        getActorAdministrator: async () => null,
    };
}
