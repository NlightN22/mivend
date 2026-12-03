import type { PropertyValueSetRow } from './entities/erp-property-value-set.entity';

// A facet value code is a varchar(255).
export const MAX_FACET_VALUE_LENGTH = 255;

export interface PropertyDef {
    name: string;
    isActive: boolean;
}

export interface ValueDef {
    name: string;
    isActive: boolean;
    memberIds: string[] | null;
}

export interface FacetPair {
    key: string;
    value: string;
}

// Catalog values only: a value id may be a plain value or a multiple value (one facet value per member); an id found
// in no catalog (for example a manufacturer reference) gives nothing.
export function resolveSetFacets(
    rows: PropertyValueSetRow[],
    properties: Map<string, PropertyDef>,
    values: Map<string, ValueDef>,
): FacetPair[] {
    const seen = new Set<string>();
    const pairs: FacetPair[] = [];
    const add = (key: string, value: string | undefined): void => {
        const text = value?.trim();
        if (!text || text.length > MAX_FACET_VALUE_LENGTH || seen.has(`${key}\u0000${text}`))
            return;
        seen.add(`${key}\u0000${text}`);
        pairs.push({ key, value: text });
    };
    for (const row of rows) {
        const property = properties.get(row.propertyId);
        if (!property?.isActive || !property.name.trim()) continue;
        const value = values.get(row.valueId);
        if (!value) continue;
        if (value.memberIds) {
            for (const memberId of value.memberIds) {
                const member = values.get(memberId);
                if (member?.isActive) add(property.name.trim(), member.name);
            }
        } else if (value.isActive) {
            add(property.name.trim(), value.name);
        }
    }
    return pairs;
}

// Ids to load for a set: the properties, the referenced values and (second pass) their members.
export function referencedIds(rows: PropertyValueSetRow[]): {
    propertyIds: string[];
    valueIds: string[];
} {
    return {
        propertyIds: [...new Set(rows.map(r => r.propertyId))],
        valueIds: [...new Set(rows.map(r => r.valueId))],
    };
}

// Only catalog (reference) rows are kept: number, string and boolean rows never become facet values.
export function toSetRows(rows: unknown): PropertyValueSetRow[] {
    if (!Array.isArray(rows)) return [];
    const result: PropertyValueSetRow[] = [];
    for (const item of rows) {
        if (typeof item !== 'object' || item === null) continue;
        const row = item as Record<string, unknown>;
        const propertyId = (row.property as { id?: unknown } | undefined)?.id;
        if (typeof propertyId !== 'string' || !propertyId) continue;
        const valueId = (row.referenceValue as { id?: unknown } | undefined)?.id;
        if (typeof valueId === 'string' && valueId) result.push({ propertyId, valueId });
    }
    return result;
}
