import type { FieldRule } from './mechanism-template.types';

export type TermKind = 'REQUIRED' | 'FIXED' | 'BELOW_MIN' | 'ABOVE_MAX' | 'UNCOMPARABLE';
export type TermIssue = `TERM_${string}_${TermKind}`;

export interface TermsDraft {
    settlementInterval: string;
    scale: Array<{ threshold: number; ratePercent: number }>;
    goalAmount: number | null;
    goalSnapshotAmount?: number | null;
    goalPartnerCommitmentUuid?: string | null;
    limitAmount?: number | null;
    limitPerParticipant?: number | null;
    limitProgram?: number | null;
}

const NUMBERS = [
    { field: 'goalAmount', token: 'GOAL', ceiling: false },
    { field: 'limitAmount', token: 'LIMIT', ceiling: true },
    { field: 'limitPerParticipant', token: 'LIMIT_EACH', ceiling: true },
    { field: 'limitProgram', token: 'LIMIT_PROGRAM', ceiling: true },
] as const;

const fixed = (rule: FieldRule): boolean =>
    rule.presence === 'locked' || rule.presence === 'hidden';

// A locked or hidden field left empty takes the template's default; a different value is refused later.
export function applyTerms<T extends TermsDraft>(draft: T, rules: FieldRule[]): T {
    const next: TermsDraft = { ...draft };
    for (const rule of rules) {
        if (!fixed(rule) || rule.default === null) continue;
        if (rule.field === 'settlementInterval' && !next.settlementInterval) {
            next.settlementInterval = rule.default;
        }
        const number = NUMBERS.find(n => n.field === rule.field);
        if (!number || !(number.field in next) || next[number.field] !== null) continue;
        if (number.field === 'goalAmount' && next.goalPartnerCommitmentUuid) continue;
        next[number.field] = Number(rule.default);
    }
    return next as T;
}

const rangeKind = (value: number, rule: FieldRule): TermKind | null => {
    if (rule.min !== null && value < rule.min) return 'BELOW_MIN';
    return rule.max !== null && value > rule.max ? 'ABOVE_MAX' : null;
};

function intervalKind(draft: TermsDraft, rule: FieldRule): TermKind | null {
    const value = draft.settlementInterval;
    if (fixed(rule)) return value === (rule.default ?? '') ? null : 'FIXED';
    return rule.presence === 'required' && !value ? 'REQUIRED' : null;
}

function rateKinds(draft: TermsDraft, rule: FieldRule): Array<TermKind | null> {
    return draft.scale.map(({ ratePercent }) => {
        if (fixed(rule) && rule.default !== null) {
            return ratePercent === Number(rule.default) ? null : 'FIXED';
        }
        // The ceiling is reported by the template's maximum rate check.
        const kind = rangeKind(ratePercent, rule);
        return kind === 'ABOVE_MAX' ? null : kind;
    });
}

function commitmentKind(draft: TermsDraft, rule: FieldRule): TermKind | null {
    if (fixed(rule)) return draft.goalPartnerCommitmentUuid ? 'FIXED' : null;
    return rule.presence === 'required' && !draft.goalPartnerCommitmentUuid ? 'REQUIRED' : null;
}

function numberKind(draft: TermsDraft, rule: FieldRule, ceiling: boolean): TermKind | null {
    const field = rule.field as (typeof NUMBERS)[number]['field'];
    const value =
        (field === 'goalAmount' ? (draft.goalAmount ?? draft.goalSnapshotAmount) : draft[field]) ??
        null;
    if (fixed(rule)) {
        const expected = rule.default === null ? null : Number(rule.default);
        return value === expected ? null : 'FIXED';
    }
    if (value === null) {
        // "No limit" is above any ceiling; a linked commitment is a goal too.
        const linked = rule.field === 'goalAmount' && !!draft.goalPartnerCommitmentUuid;
        const needed = rule.presence === 'required' || (ceiling && rule.max !== null);
        return needed && !linked ? 'REQUIRED' : null;
    }
    return rangeKind(value, rule);
}

export function termIssues(draft: TermsDraft, rules: FieldRule[]): TermIssue[] {
    const issues = new Set<TermIssue>();
    const add = (token: string, kind: TermKind | null): void => {
        if (kind) issues.add(`TERM_${token}_${kind}`);
    };
    for (const rule of rules) {
        if (rule.field === 'settlementInterval') add('INTERVAL', intervalKind(draft, rule));
        if (rule.field === 'ratePercent') rateKinds(draft, rule).forEach(k => add('RATE', k));
        if (rule.field === 'commitment' && 'goalPartnerCommitmentUuid' in draft) {
            add('COMMITMENT', commitmentKind(draft, rule));
        }
        const number = NUMBERS.find(n => n.field === rule.field);
        if (number && number.field in draft) {
            add(number.token, numberKind(draft, rule, number.ceiling));
        }
    }
    return [...issues];
}
