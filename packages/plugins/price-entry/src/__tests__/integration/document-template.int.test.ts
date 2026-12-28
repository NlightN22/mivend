import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { AutoIncrementIdStrategy } from '@vendure/core';
import { setEntityIdStrategy } from '@vendure/core/dist/entity/set-entity-id-strategy';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import { MechanismTemplate, MechanismTemplateReadService } from '@mivend/plugin-rebate';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext as ctx,
    testSchemaOptions,
} from 'shared';

import { DiscountRegistryEntry } from '../../../index';
import { DiscountGrantRequest } from '../../discount-grant-request.entity';
import { DiscountRegistryService } from '../../discount-registry.service';
import { DiscountGrantWorkRequestService } from '../../discount-grant-work-request.service';
import { DocumentTemplateService } from '../../document-template.service';
import { GrantBenefitService } from '../../grant-benefit.service';
import { GrantRequestPort } from '../../grant-request.port';
import { MarketingActivity } from '../../marketing-activity.entity';
import { MarketingActivityMechanic } from '../../marketing-activity-mechanic.entity';
import { MarketingActivityService } from '../../marketing-activity.service';
import type { FieldRule } from '../../document-template-values';
import type { CreateMarketingActivityInput } from '../../marketing-activity.types';

// Real Postgres: a document keeps the template version it was made from, and only published versions are taken.
const ENTITIES = [
    Counterparty,
    Partner,
    PartnerCounterparty,
    DiscountGrantRequest,
    DiscountRegistryEntry,
    MarketingActivity,
    MarketingActivityMechanic,
    MechanismTemplate,
];
const { schema, extra } = testSchemaOptions('document_template');
const day = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString();
const input = (templateUuid?: string, percent = 7): CreateMarketingActivityInput => ({
    title: 'Spring promotion',
    priceTypeCode: 'price-type-wholesale',
    facetCode: 'group',
    facetValueCode: 'group-a',
    percent,
    periodFrom: day(-1),
    periodTo: day(60),
    counterpartyIds: [],
    justification: 'seasonal',
    templateUuid,
});

let dataSource: DataSource;
let templates: DocumentTemplateService;
let activities: MarketingActivityService;
let roles = ['manager'];

const version = async (
    n: number,
    status: 'draft' | 'published' | 'retired',
    max: number,
    allowedRoles: string[] = [],
    documentKinds: string[] = ['marketing-activity'],
    extraRules: FieldRule[] = [],
    mechanics: string[] = ['extra-discount-percent'],
): Promise<string> => {
    const uuid = `00000000-0000-4000-8000-00000000000${n}`;
    await dataSource.getRepository(MechanismTemplate).save(
        new MechanismTemplate({
            uuid,
            key: 'promo',
            version: n,
            number: '1000000001',
            name: 'Promo',
            status,
            mechanics,
            documentKinds,
            allowedRoles,
            fieldRules: [
                { field: 'discountPercent', presence: 'required', default: null, min: 1, max },
                ...extraRules,
            ],
            definition: { metrics: [], intervals: [] },
        }),
    );
    return uuid;
};
const retire = (uuid: string): Promise<unknown> =>
    dataSource.getRepository(MechanismTemplate).update({ uuid }, { status: 'retired' });

beforeAll(async () => {
    setEntityIdStrategy(new AutoIncrementIdStrategy(), ENTITIES);
    await createTestSchema(schema);
    const bootstrap = new DataSource({ type: 'postgres', ...testDataSourceConnectionOptions() });
    await bootstrap.initialize();
    await bootstrap.query('SELECT pg_advisory_lock(470001)');
    await bootstrap.query('CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public');
    await bootstrap.query('SELECT pg_advisory_unlock(470001)');
    await bootstrap.destroy();
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: ENTITIES,
        synchronize: true,
    });
    await dataSource.initialize();
    const connection = createTestConnection(dataSource);
    let sequence = 1000;
    const numbering = { next: async () => String(++sequence) } as never;
    const port = new GrantRequestPort();
    port.register({ enqueue: async () => undefined });
    const registry = new DiscountRegistryService(connection, numbering);
    const access = {
        getActorErpId: async () => 'manager-1',
        getActorIdentity: async () => ({ roleCodes: roles, branchId: null }),
        getActorAdministrator: async () => null,
        resolveCounterpartyScope: async () => ({ kind: 'all' }),
    } as never;
    templates = new DocumentTemplateService(new MechanismTemplateReadService(connection), access);
    const grants = new DiscountGrantWorkRequestService(
        connection,
        access,
        numbering,
        registry,
        port,
        { evaluate: async () => ({ findings: [], strongestConsequence: null }) } as never,
        { plan: async () => null } as never,
        new GrantBenefitService(connection, {} as never),
        { assertWithinCaps: async () => undefined } as never,
    );
    activities = new MarketingActivityService(connection, numbering, grants, registry, templates);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('documents made from a published template', () => {
    it('files without a template while none is published, and needs one afterwards', async () => {
        await version(9, 'draft', 10);
        await expect(activities.create(ctx, input())).resolves.toMatchObject({ template: null });
        const first = await version(1, 'published', 10);
        await expect(activities.create(ctx, input())).rejects.toThrow('CHOICE_REQUIRED');
        await expect(activities.create(ctx, input(first, 11))).rejects.toThrow(
            'RANGE:discountPercent',
        );
        const made = await activities.create(ctx, input(first));
        expect(made.template).toMatchObject({ uuid: first, version: 1 });

        await retire(first);
        const second = await version(2, 'published', 5);
        await expect(activities.create(ctx, input(first))).rejects.toThrow('UNAVAILABLE');
        const kept = await activities.findOne(ctx, made.id, ['price-type-wholesale']);
        expect(kept).toMatchObject({ percent: 7, template: { uuid: first, version: 1 } });
        await retire(second);
    });

    it('offers a role-restricted template only to its roles and still requires one from others', async () => {
        const restricted = await version(3, 'published', 10, ['head']);
        await expect(templates.options(ctx, 'marketing-activity')).resolves.toMatchObject({
            required: true,
            templates: [],
        });
        await expect(activities.create(ctx, input(restricted))).rejects.toThrow('UNAVAILABLE');
        roles = ['head'];
        const offered = await templates.options(ctx, 'marketing-activity');
        expect(offered.templates.map(t => t.uuid)).toEqual([restricted]);
        await expect(templates.options(ctx, 'special-terms')).resolves.toMatchObject({
            required: false,
            templates: [],
        });
    });

    it('holds special terms to their own published template: kind, role, range, scope', async () => {
        const terms = { percent: 6, benefitType: 'additional-discount' };
        const apply = (
            uuid: string | undefined,
            over: object = {},
            mode: 'draft' | 'submit' = 'submit',
        ): ReturnType<typeof templates.apply> =>
            templates.apply(ctx, 'special-terms', { ...terms, templateUuid: uuid, ...over }, mode);
        await expect(apply(undefined)).resolves.toMatchObject({ template: null });
        roles = ['manager'];
        await retire('00000000-0000-4000-8000-000000000003');
        const marketingOnly = await version(4, 'published', 10);
        await expect(apply(undefined)).resolves.toMatchObject({ template: null });
        await expect(apply(marketingOnly)).rejects.toThrow('UNAVAILABLE');
        await retire(marketingOnly);

        const scoped = await version(
            5,
            'published',
            10,
            [],
            ['special-terms'],
            [{ field: 'scope', presence: 'required', default: null, min: null, max: null }],
        );
        await expect(apply(undefined)).rejects.toThrow('CHOICE_REQUIRED');
        await expect(apply(scoped, { percent: 11 })).rejects.toThrow('RANGE:discountPercent');
        await expect(apply(scoped)).rejects.toThrow('REQUIRED:scope');
        await expect(apply(scoped, {}, 'draft')).resolves.toMatchObject({
            template: { version: 5 },
        });
        await expect(apply(scoped, { counterpartyIds: ['7'] })).resolves.toMatchObject({
            template: { uuid: scoped },
        });
        await retire(scoped);

        const restricted = await version(6, 'published', 10, ['head'], ['special-terms']);
        await expect(apply(restricted)).rejects.toThrow('UNAVAILABLE');
        roles = ['head'];
        await expect(apply(restricted)).resolves.toMatchObject({ template: { uuid: restricted } });
        roles = ['manager'];
        await retire(restricted);
        await expect(apply(undefined)).resolves.toMatchObject({ template: null });
    });

    it('lets a published marketing template allow a gift or a bundle, and refuses them otherwise', async () => {
        roles = ['manager'];
        const gift = (uuid: string, benefitType: string): ReturnType<typeof templates.apply> =>
            templates.apply(
                ctx,
                'marketing-activity',
                { benefitType, templateUuid: uuid, percent: null },
                'submit',
            );
        const percentOnly = await version(7, 'published', 10);
        await expect(gift(percentOnly, 'gift')).rejects.toThrow('BENEFIT');
        await retire(percentOnly);
        const quantity = await version(
            8,
            'published',
            10,
            [],
            ['marketing-activity'],
            [],
            ['extra-discount-percent', 'buy-x-get-y', 'bundle'],
        );
        await expect(gift(quantity, 'gift')).resolves.toMatchObject({
            template: { uuid: quantity },
        });
        await expect(gift(quantity, 'bundle')).resolves.toMatchObject({
            template: { uuid: quantity },
        });
        await retire(quantity);
    });
});
