import { createHash } from 'node:crypto';

import type { TypedValueKind } from './entities/erp-property-typed-value.entity';

export interface TypedValueRow {
    propertyId: string;
    kind: TypedValueKind;
    valueKey: string;
    textValue: string | null;
    numberValue: string | null;
    boolValue: boolean | null;
}

const digest = (text: string): string => createHash('md5').update(text).digest('hex');

function mapRow(row: Record<string, unknown>, propertyId: string): TypedValueRow | undefined {
    const base = { propertyId, textValue: null, numberValue: null, boolValue: null };
    const { numberValue, boolValue, stringValue } = row;
    if (typeof numberValue === 'number' && Number.isFinite(numberValue)) {
        const text = String(numberValue);
        return { ...base, kind: 'number', valueKey: `number:${text}`, numberValue: text };
    }
    if (typeof boolValue === 'boolean') {
        return { ...base, kind: 'boolean', valueKey: `boolean:${boolValue}`, boolValue };
    }
    if (typeof stringValue === 'string' && stringValue.trim()) {
        const text = stringValue.trim();
        return { ...base, kind: 'text', valueKey: `text:${digest(text)}`, textValue: text };
    }
    return undefined;
}

// Reference rows go to the value set; a property keeps each distinct typed value once.
export function toTypedRows(rows: unknown): TypedValueRow[] {
    if (!Array.isArray(rows)) return [];
    const seen = new Set<string>();
    const result: TypedValueRow[] = [];
    for (const item of rows) {
        if (typeof item !== 'object' || item === null) continue;
        const row = item as Record<string, unknown>;
        const propertyId = (row.property as { id?: unknown } | undefined)?.id;
        if (typeof propertyId !== 'string' || !propertyId) continue;
        if ((row.referenceValue as { id?: unknown } | undefined)?.id) continue;
        const mapped = mapRow(row, propertyId);
        if (!mapped || seen.has(`${propertyId}\u0000${mapped.valueKey}`)) continue;
        seen.add(`${propertyId}\u0000${mapped.valueKey}`);
        result.push(mapped);
    }
    return result;
}
