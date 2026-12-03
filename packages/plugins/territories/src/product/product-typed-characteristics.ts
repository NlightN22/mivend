import { UserInputError } from '@vendure/core';

import {
    MAX_CHARACTERISTIC_KEY_LENGTH,
    MAX_CONTAINS_LENGTH,
    MAX_TYPED_CONDITIONS_PER_RULE,
} from './product-limits';
import type { SqlParams } from './product-rule-sql';
import type { TypedCharacteristic } from './product-rule-types';

// Typed values of a product owner (kept by the property values stream); the key is the property name in erp_property.
export const TYPED_VALUE_TABLE = 'erp_property_typed_value';
const KINDS = ['text', 'number', 'boolean'] as const;

export function normalizeTyped(entries: readonly TypedCharacteristic[]): TypedCharacteristic[] {
    if (entries.length > MAX_TYPED_CONDITIONS_PER_RULE) {
        throw new UserInputError(
            `A rule has ${entries.length} characteristic conditions, at most ${MAX_TYPED_CONDITIONS_PER_RULE}`,
        );
    }
    return entries.map(entry => {
        const key = entry.key?.trim();
        if (!key || [...key].length > MAX_CHARACTERISTIC_KEY_LENGTH) {
            throw new UserInputError('A characteristic condition needs a key');
        }
        if (!KINDS.includes(entry.kind)) throw new UserInputError('Unknown characteristic kind');
        if (entry.kind === 'text') {
            const contains = entry.contains?.trim();
            if (!contains || [...contains].length > MAX_CONTAINS_LENGTH) {
                throw new UserInputError(
                    `A text condition needs 1 to ${MAX_CONTAINS_LENGTH} characters`,
                );
            }
            return { key, kind: 'text', contains };
        }
        if (entry.kind === 'number') {
            const { min, max } = entry;
            const bounds = [min, max].filter(b => b !== undefined && b !== null);
            if (bounds.length === 0 || bounds.some(b => !Number.isFinite(b))) {
                throw new UserInputError('A number condition needs a min and/or a max');
            }
            if (min != null && max != null && min > max) {
                throw new UserInputError('A number condition needs min not above max');
            }
            return {
                key,
                kind: 'number',
                ...(min != null ? { min } : {}),
                ...(max != null ? { max } : {}),
            };
        }
        if (typeof entry.value !== 'boolean') {
            throw new UserInputError('A yes/no condition needs a value');
        }
        return { key, kind: 'boolean', value: entry.value };
    });
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, c => `\\${c}`);

function entrySql(entry: TypedCharacteristic, params: SqlParams): string {
    if (entry.kind === 'text') {
        return `(tv.kind = 'text' AND lower(tv."textValue") LIKE ${params.add(`%${escapeLike((entry.contains ?? '').toLowerCase())}%`)})`;
    }
    if (entry.kind === 'number') {
        const parts = ["tv.kind = 'number'"];
        if (entry.min != null) parts.push(`tv."numberValue" >= ${params.add(entry.min)}::numeric`);
        if (entry.max != null) parts.push(`tv."numberValue" <= ${params.add(entry.max)}::numeric`);
        return `(${parts.join(' AND ')})`;
    }
    return `(tv.kind = 'boolean' AND tv."boolValue" = ${params.add(entry.value === true)}::boolean)`;
}

// One EXISTS per key (entries of a key ORed); the keys are ANDed by the caller.
export function typedConditionsSql(
    entries: readonly TypedCharacteristic[],
    params: SqlParams,
): string[] {
    const byKey = new Map<string, TypedCharacteristic[]>();
    for (const entry of entries) byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), entry]);
    return [...byKey].map(
        ([key, list]) => `EXISTS (SELECT 1 FROM ${TYPED_VALUE_TABLE} tv
            JOIN erp_property ep ON ep."entityId" = tv."propertyId" AND ep."isActive"
            WHERE tv."ownerId" = p."customFieldsExternalid" AND ep.name = ${params.add(key)}
              AND (${list.map(entry => entrySql(entry, params)).join(' OR ')}))`,
    );
}
