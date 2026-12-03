import type { CharacteristicFilterInput } from '../api/generated/graphql';
import { CharacteristicFilterKind } from '../api/generated/graphql';

export type CharacteristicCondition =
    | { key: string; kind: 'number'; min: number | null; max: number | null }
    | { key: string; kind: 'boolean'; value: boolean }
    | { key: string; kind: 'text'; contains: string };

export function isActiveCondition(c: CharacteristicCondition): boolean {
    if (c.kind === 'number') return c.min != null || c.max != null;
    if (c.kind === 'text') return c.contains.trim() !== '';
    return true;
}

const MAX_TEXT_LENGTH = 200;

export function isValidCondition(c: CharacteristicCondition): boolean {
    if (c.kind === 'number') {
        const ok = (v: number | null): boolean => v == null || Number.isFinite(v);
        return ok(c.min) && ok(c.max) && (c.min == null || c.max == null || c.min <= c.max);
    }
    if (c.kind === 'text') return c.contains.trim().length <= MAX_TEXT_LENGTH;
    return true;
}

export function setCondition(
    list: CharacteristicCondition[],
    next: CharacteristicCondition,
): CharacteristicCondition[] {
    const rest = list.filter(c => c.key !== next.key);
    return isActiveCondition(next) ? [...rest, next] : rest;
}

export function removeCondition(
    list: CharacteristicCondition[],
    key: string,
): CharacteristicCondition[] {
    return list.filter(c => c.key !== key);
}

const KIND_ENUM = {
    number: CharacteristicFilterKind.Number,
    boolean: CharacteristicFilterKind.Boolean,
    text: CharacteristicFilterKind.Text,
};

export function toCharacteristicFilters(
    list: CharacteristicCondition[],
    supported: boolean,
): CharacteristicFilterInput[] | undefined {
    const active = list.filter(c => isActiveCondition(c) && isValidCondition(c));
    if (!supported || active.length === 0) return undefined;
    return active.map(c => {
        if (c.kind === 'number') {
            return { key: c.key, kind: KIND_ENUM.number, min: c.min, max: c.max };
        }
        if (c.kind === 'boolean') return { key: c.key, kind: KIND_ENUM.boolean, value: c.value };
        return { key: c.key, kind: KIND_ENUM.text, contains: c.contains.trim() };
    });
}

export function serializeConditions(list: CharacteristicCondition[]): string | undefined {
    const active = list.filter(isActiveCondition);
    return active.length ? JSON.stringify(active) : undefined;
}

function parseOne(raw: unknown): CharacteristicCondition | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.key !== 'string' || !r.key) return null;
    const bound = (v: unknown): number | null =>
        typeof v === 'number' && Number.isFinite(v) ? v : null;
    if (r.kind === 'number') {
        const c = { key: r.key, kind: 'number' as const, min: bound(r.min), max: bound(r.max) };
        return isActiveCondition(c) && isValidCondition(c) ? c : null;
    }
    if (r.kind === 'boolean' && typeof r.value === 'boolean') {
        return { key: r.key, kind: 'boolean', value: r.value };
    }
    if (r.kind === 'text' && typeof r.contains === 'string' && r.contains.trim()) {
        const c = { key: r.key, kind: 'text' as const, contains: r.contains };
        return isValidCondition(c) ? c : null;
    }
    return null;
}

export function parseConditions(raw: unknown): CharacteristicCondition[] {
    if (typeof raw !== 'string' || !raw) return [];
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const seen = new Set<string>();
        const out: CharacteristicCondition[] = [];
        for (const item of parsed) {
            const c = parseOne(item);
            if (c && !seen.has(c.key)) {
                seen.add(c.key);
                out.push(c);
            }
        }
        return out;
    } catch {
        return [];
    }
}

export interface CharacteristicKindLike {
    key: string;
    kind: string;
    min?: number | null;
    max?: number | null;
}

export interface CharacteristicField {
    key: string;
    kind: 'number' | 'boolean' | 'text';
    min?: number | null;
    max?: number | null;
}

export function toFields(kinds: CharacteristicKindLike[]): CharacteristicField[] {
    return kinds.flatMap(k =>
        k.kind === 'number' || k.kind === 'boolean' || k.kind === 'text'
            ? [{ key: k.key, kind: k.kind, min: k.min, max: k.max }]
            : [],
    );
}

export interface CharacteristicValue {
    min?: number | null;
    max?: number | null;
    value?: boolean | null;
    contains?: string;
}

export function toValues(list: CharacteristicCondition[]): Record<string, CharacteristicValue> {
    const out: Record<string, CharacteristicValue> = {};
    for (const c of list) {
        if (c.kind === 'number') out[c.key] = { min: c.min, max: c.max };
        else if (c.kind === 'boolean') out[c.key] = { value: c.value };
        else out[c.key] = { contains: c.contains };
    }
    return out;
}
