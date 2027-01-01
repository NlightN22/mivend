import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CustomFields } from '@vendure/core';
import { preBootstrapConfig } from '@vendure/core/dist/bootstrap';
import { addGraphQLCustomFields } from '@vendure/core/dist/api/config/graphql-custom-fields';

import {
    CLIENT_WRITABLE_CUSTOM_FIELDS,
    applyCustomFieldWritePolicy,
    findUnguardedCustomFields,
} from '../../custom-field-write-policy.plugin';

type Schema = ReturnType<typeof addGraphQLCustomFields>;

let customFields: Required<CustomFields>;

beforeAll(async () => {
    vi.stubEnv('INSTANCE_TYPE', 'central');
    vi.stubEnv('INSTANCE_NUMBER_CODE', '001');
    const { config } = await import('../../vendure-config');
    customFields = (await preBootstrapConfig(config)).customFields;
}, 60_000);

function inputFieldNames(schema: Schema, name: string): string[] {
    const type = schema.getType(name) as { getFields?: () => Record<string, unknown> } | undefined;
    return type?.getFields ? Object.keys(type.getFields()) : [];
}

function baseSdl(entities: string[]): string {
    const types = entities.map(
        e =>
            `type ${e} { id: ID! } input Create${e}Input { id: ID } input Update${e}Input { id: ID }`,
    );
    const relations = new Set<string>();
    for (const fields of Object.values(customFields)) {
        for (const f of fields ?? []) {
            if (f.type === 'relation') relations.add(f.graphQLType || f.entity.name);
        }
    }
    const stubs = [...relations]
        .filter(r => !entities.includes(r))
        .map(r => `type ${r} { id: ID! }`);
    return `${[...types, ...stubs].join('\n')}\ntype Query { order: Order }`;
}

describe('client-writable custom fields (#266)', () => {
    it.each([
        ['Shop API', true],
        ['Admin API', false],
    ])(
        '%s exposes no custom field outside the allow-list in any Create/Update input',
        (_api, publicOnly) => {
            const entities = Object.keys(customFields).filter(e => e !== 'OrderLine');
            const schema = addGraphQLCustomFields(baseSdl(entities), customFields, publicOnly);
            const leaked: string[] = [];
            for (const entity of entities) {
                const allowed = CLIENT_WRITABLE_CUSTOM_FIELDS[entity] ?? [];
                for (const input of [
                    `Create${entity}CustomFieldsInput`,
                    `Update${entity}CustomFieldsInput`,
                ]) {
                    for (const name of inputFieldNames(schema, input)) {
                        if (!allowed.includes(name)) leaked.push(`${input}.${name}`);
                    }
                }
            }
            expect(leaked).toEqual([]);
        },
    );

    it('hides staff-written internal fields from the Shop API but keeps them in Admin', () => {
        const entities = Object.keys(customFields).filter(e => e !== 'OrderLine');
        const sdl = `${baseSdl(entities)}\ntype OrderLine { id: ID! }`;
        const shop = addGraphQLCustomFields(sdl, customFields, true);
        const admin = addGraphQLCustomFields(sdl, customFields, false);
        const cases: Array<[string, string]> = [
            ['OrderLineCustomFields', 'manualPriceReason'],
            ['OrderCustomFields', 'placedByAdministratorId'],
        ];
        for (const [type, field] of cases) {
            expect(inputFieldNames(shop, type), `shop ${type}`).not.toContain(field);
            expect(inputFieldNames(admin, type), `admin ${type}`).toContain(field);
        }
    });

    it('keeps every OrderLine field readonly: Vendure does not strip them from the addItemToOrder input', () => {
        const writable = (customFields.OrderLine ?? []).filter(f => !f.readonly).map(f => f.name);
        expect(writable).toEqual([]);
    });

    it('reports a field registered after the policy ran, so bootstrap can refuse to start', () => {
        expect(findUnguardedCustomFields(customFields)).toEqual([]);
        const late: Required<CustomFields> = {
            ...customFields,
            Order: [...(customFields.Order ?? []), { name: 'late', type: 'string' as const }],
        };
        expect(findUnguardedCustomFields(late)).toEqual(['Order.late']);
        expect(findUnguardedCustomFields(applyCustomFieldWritePolicy(late))).toEqual([]);
    });

    it('lists only entities and fields that exist', () => {
        for (const [entity, names] of Object.entries(CLIENT_WRITABLE_CUSTOM_FIELDS)) {
            const defined = (customFields[entity as keyof CustomFields] ?? []).map(f => f.name);
            expect(defined, entity).toEqual(expect.arrayContaining([...names]));
        }
    });

    it('keeps the default branch out of the client API: it moves only through setDefaultBranch (#286)', () => {
        const field = customFields.GlobalSettings?.find(f => f.name === 'defaultBranchId');
        expect(CLIENT_WRITABLE_CUSTOM_FIELDS.GlobalSettings).not.toContain('defaultBranchId');
        expect(applyCustomFieldWritePolicy(customFields).GlobalSettings).toContainEqual(
            expect.objectContaining({ name: field?.name, readonly: true }),
        );
    });

    it('lets staff edit the picking stages in the admin settings (#394)', () => {
        expect(CLIENT_WRITABLE_CUSTOM_FIELDS.GlobalSettings).toContain('pickingWorkStages');
        const guarded = applyCustomFieldWritePolicy(customFields).GlobalSettings;
        expect(guarded?.find(f => f.name === 'pickingWorkStages')?.readonly).not.toBe(true);
    });

    it('lets staff edit the concentration class thresholds in the admin settings (#493)', () => {
        const guarded = applyCustomFieldWritePolicy(customFields).GlobalSettings;
        for (const name of ['concentrationClassAPercent', 'concentrationClassBPercent'])
            expect(guarded?.find(f => f.name === name)?.readonly).not.toBe(true);
    });

    it('keeps the partner sync settings out of the client API: only the settings mutation writes them (#471)', () => {
        const guarded = applyCustomFieldWritePolicy(customFields).GlobalSettings;
        for (const name of ['partnerSyncGroupErpId', 'partnerSyncIntervalMinutes']) {
            const field = customFields.GlobalSettings?.find(f => f.name === name);
            expect(CLIENT_WRITABLE_CUSTOM_FIELDS.GlobalSettings).not.toContain(name);
            expect(field?.internal).toBe(true);
            expect(guarded).toContainEqual(expect.objectContaining({ name, readonly: true }));
        }
    });
});
