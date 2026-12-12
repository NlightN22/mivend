import { ScopeError } from './scope-errors';
import { SUBJECT_TYPES, type GroupNode, type SubjectType } from './types';

export interface CriterionInput {
    sliceKey: string;
    operator: string;
    value?: unknown;
    exclude?: boolean | null;
}

export interface GroupInput {
    operator: string;
    criteria: CriterionInput[];
    groups?: GroupInput[] | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toTree(input: GroupInput): GroupNode {
    if (input.operator !== 'AND' && input.operator !== 'OR') {
        throw new ScopeError('value', 'group operator');
    }
    return {
        operator: input.operator,
        criteria: input.criteria.map(c => ({
            sliceKey: c.sliceKey,
            operator: c.operator,
            value: c.value ?? null,
            exclude: c.exclude === true,
        })),
        groups: (input.groups ?? []).map(toTree),
    };
}

export function toSubjectType(value: string): SubjectType {
    if (!(SUBJECT_TYPES as readonly string[]).includes(value)) {
        throw new ScopeError('value', 'subject type');
    }
    return value as SubjectType;
}

export function toSubjectId(value: string): number {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new ScopeError('subjectNotFound');
    return id;
}

export function toUuid(value: string): string {
    if (!UUID.test(value)) throw new ScopeError('value', 'uuid');
    return value.toLowerCase();
}
