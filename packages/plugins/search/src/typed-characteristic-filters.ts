import { UserInputError } from '@vendure/core';

export const MAX_TYPED_FILTERS = 50;
export const MAX_CONTAINS_LENGTH = 200;

export type CharacteristicFilterKind = 'exact' | 'text' | 'number' | 'boolean';

export interface CharacteristicFilterInput {
    key: string;
    kind?: CharacteristicFilterKind | null;
    contains?: string | null;
    min?: number | null;
    max?: number | null;
    value?: boolean | null;
}

export type TypedCharacteristicEntry =
    | { key: string; kind: 'text'; contains: string }
    | { key: string; kind: 'number'; min?: number; max?: number }
    | { key: string; kind: 'boolean'; value: boolean };

function invalid(index: number, reason: string): never {
    throw new UserInputError(`Invalid characteristic filter #${index + 1}: ${reason}`);
}

function toEntry(f: CharacteristicFilterInput, i: number): TypedCharacteristicEntry {
    if (!f.key) invalid(i, 'key is required');
    switch (f.kind) {
        case 'text': {
            const contains = f.contains?.trim() ?? '';
            if (!contains || contains.length > MAX_CONTAINS_LENGTH) {
                invalid(i, `contains must be 1-${MAX_CONTAINS_LENGTH} characters`);
            }
            return { key: f.key, kind: 'text', contains };
        }
        case 'number': {
            const min = f.min ?? undefined;
            const max = f.max ?? undefined;
            if (min === undefined && max === undefined) invalid(i, 'min or max is required');
            if (
                (min !== undefined && !Number.isFinite(min)) ||
                (max !== undefined && !Number.isFinite(max))
            ) {
                invalid(i, 'min and max must be finite');
            }
            if (min !== undefined && max !== undefined && min > max) invalid(i, 'min exceeds max');
            return {
                key: f.key,
                kind: 'number',
                ...(min !== undefined ? { min } : {}),
                ...(max !== undefined ? { max } : {}),
            };
        }
        case 'boolean':
            if (typeof f.value !== 'boolean') invalid(i, 'value is required');
            return { key: f.key, kind: 'boolean', value: f.value };
        default:
            return invalid(i, 'kind must be text, number or boolean');
    }
}

export function toTypedCharacteristicEntries(
    filters: CharacteristicFilterInput[] | null | undefined,
): TypedCharacteristicEntry[] {
    if (!filters || filters.length === 0) return [];
    if (filters.length > MAX_TYPED_FILTERS) {
        throw new UserInputError(`At most ${MAX_TYPED_FILTERS} characteristic filters are allowed`);
    }
    return filters.map(toEntry);
}
