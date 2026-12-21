import {
    BUDGET_POLICIES,
    CALCULATED_METRICS,
    COMPATIBILITIES,
    CONTROL_LEVELS,
    DOCUMENT_KINDS,
    DOCUMENT_MECHANICS,
    GOAL_KINDS,
    INTERVALS,
    JOINING_MODES,
    MECHANICS,
    METRICS,
    PRESENCES,
    REBATE_DOCUMENT_KINDS,
    TEMPLATE_FIELDS,
} from './mechanism-template-codes';
import { ladderIssues } from './ladder-scale';
import type { FieldRule, TemplateContent, TemplateDefinition } from './mechanism-template.types';

export type TemplateIssue =
    | 'NAME_INVALID'
    | 'PURPOSE_TOO_LONG'
    | 'CODE_UNKNOWN'
    | 'FIELD_RULE_INVALID'
    | 'RANGE_INVALID'
    | 'DOCUMENT_KIND_MISSING'
    | 'MECHANIC_MISSING'
    | 'MECHANIC_NOT_ALLOWED'
    | 'MECHANICS_NOT_COMBINABLE'
    | 'REBATE_DOCUMENT_AMBIGUOUS'
    | 'FIELD_NOT_APPLICABLE'
    | 'DEFAULT_REQUIRED'
    | 'DEFAULT_OUT_OF_RANGE'
    | 'METRIC_MISSING'
    | 'METRIC_NOT_CALCULATED'
    | 'INTERVAL_MISSING'
    | 'PROGRAM_SETTINGS_MISSING'
    | 'LADDER_INVALID';

const known = (values: string[], allowed: string[]): boolean =>
    values.every(value => allowed.includes(value)) && new Set(values).size === values.length;

const decimal = (value: string): number | null =>
    /^\d+(\.\d{1,4})?$/.test(value) ? Number(value) : null;

function ruleIssues(rule: FieldRule): TemplateIssue[] {
    const def = TEMPLATE_FIELDS.find(f => f.code === rule.field);
    if (!def || !PRESENCES.includes(rule.presence)) return ['CODE_UNKNOWN'];
    const numeric = def.type === 'percent' || def.type === 'money' || def.type === 'number';
    const bounds = [rule.min, rule.max].filter((v): v is number => v !== null);
    if (bounds.length > 0 && !numeric) return ['RANGE_INVALID'];
    if (bounds.some(v => !Number.isFinite(v) || v < 0)) return ['RANGE_INVALID'];
    if (rule.min !== null && rule.max !== null && rule.min > rule.max) return ['RANGE_INVALID'];
    if (def.type === 'percent' && bounds.some(v => v > 100)) return ['RANGE_INVALID'];
    if (rule.default !== null && numeric && decimal(rule.default) === null)
        return ['FIELD_RULE_INVALID'];
    if (rule.field === 'settlementInterval' && rule.default && !INTERVALS.includes(rule.default))
        return ['FIELD_RULE_INVALID'];
    return [];
}

// What a draft must satisfy to be stored: it may be incomplete, never malformed.
export function draftIssues(content: TemplateContent, builtIn: boolean): TemplateIssue[] {
    const issues = new Set<TemplateIssue>();
    const name = content.name?.trim() ?? '';
    if ((!name && !builtIn) || name.length > 200) issues.add('NAME_INVALID');
    if ((content.purpose?.length ?? 0) > 2000) issues.add('PURPOSE_TOO_LONG');
    const codes: Array<[string[], string[]]> = [
        [content.mechanics, MECHANICS],
        [content.documentKinds, DOCUMENT_KINDS],
        [content.metrics, METRICS],
        [content.intervals, INTERVALS],
        [content.goalKinds, GOAL_KINDS],
        [content.budgetPolicies, BUDGET_POLICIES],
        [content.joiningModes, JOINING_MODES],
        [[content.controlLevel], CONTROL_LEVELS],
        [[content.compatibility], COMPATIBILITIES],
    ];
    if (codes.some(([values, allowed]) => !known(values, allowed))) issues.add('CODE_UNKNOWN');
    const fields = content.fieldRules.map(r => r.field);
    if (new Set(fields).size !== fields.length) issues.add('FIELD_RULE_INVALID');
    content.fieldRules.flatMap(ruleIssues).forEach(issue => issues.add(issue));
    if (content.ladder && ladderIssues(content.ladder).length > 0) issues.add('LADDER_INVALID');
    return [...issues];
}

export function publishIssues(content: TemplateContent, builtIn: boolean): TemplateIssue[] {
    const issues = new Set<TemplateIssue>(draftIssues(content, builtIn));
    const { documentKinds, mechanics } = content;
    if (documentKinds.length === 0) issues.add('DOCUMENT_KIND_MISSING');
    if (mechanics.length === 0) issues.add('MECHANIC_MISSING');
    if (
        documentKinds.some(kind =>
            mechanics.some(m => !(DOCUMENT_MECHANICS[kind] ?? []).includes(m)),
        )
    ) {
        issues.add('MECHANIC_NOT_ALLOWED');
    }
    if (mechanics.length > 1 && documentKinds.join() !== 'marketing-activity') {
        issues.add('MECHANICS_NOT_COMBINABLE');
    }
    const rebateKinds = documentKinds.filter(k => REBATE_DOCUMENT_KINDS.includes(k));
    if (rebateKinds.length > 0 && documentKinds.length > 1) {
        issues.add('REBATE_DOCUMENT_AMBIGUOUS');
    }
    for (const rule of content.fieldRules) {
        const def = TEMPLATE_FIELDS.find(f => f.code === rule.field);
        if (!def) continue;
        if (!def.documentKinds.some(k => documentKinds.includes(k)))
            issues.add('FIELD_NOT_APPLICABLE');
        const fixed = rule.presence === 'locked' || (rule.presence === 'hidden' && def.mandatory);
        if (fixed && !rule.default?.trim()) issues.add('DEFAULT_REQUIRED');
        if (
            rule.field === 'settlementInterval' &&
            rule.default &&
            !content.intervals.includes(rule.default)
        ) {
            issues.add('DEFAULT_OUT_OF_RANGE');
        }
        const value = rule.default === null ? null : decimal(rule.default);
        if (
            value !== null &&
            ((rule.min !== null && value < rule.min) || (rule.max !== null && value > rule.max))
        ) {
            issues.add('DEFAULT_OUT_OF_RANGE');
        }
    }
    if (mechanics.includes('rebate')) {
        if (content.metrics.length === 0) issues.add('METRIC_MISSING');
        if (content.intervals.length === 0) issues.add('INTERVAL_MISSING');
        if (rebateKinds.length > 0 && !known(content.metrics, CALCULATED_METRICS)) {
            issues.add('METRIC_NOT_CALCULATED');
        }
    }
    // Only an individual turnover agreement calculates a progressive scale.
    if (content.scaleMethod === 'progressive') {
        if (documentKinds.join() !== 'rebate-agreement') issues.add('MECHANIC_NOT_ALLOWED');
        if (content.metrics.join() !== 'turnover') issues.add('METRIC_NOT_CALCULATED');
    }
    // A commitment belongs to one partner: only an individual agreement is judged by it.
    if (
        content.metrics.includes('commitment-fulfilment') &&
        documentKinds.includes('rebate-program')
    ) {
        issues.add('METRIC_NOT_CALCULATED');
    }
    if (
        documentKinds.includes('rebate-program') &&
        [content.goalKinds, content.budgetPolicies, content.joiningModes].some(l => l.length === 0)
    ) {
        issues.add('PROGRAM_SETTINGS_MISSING');
    }
    return [...issues];
}

export function templateDefinition(content: TemplateContent): TemplateDefinition {
    const { documentKinds } = content;
    const kind = documentKinds.includes('rebate-program')
        ? 'program'
        : documentKinds.includes('rebate-agreement')
          ? 'agreement'
          : 'other';
    const ceiling = content.fieldRules.find(r => r.field === 'ratePercent')?.max ?? null;
    return {
        kind,
        metrics: content.metrics,
        intervals: content.intervals,
        goalKinds: content.goalKinds,
        budgetPolicies: content.budgetPolicies,
        joiningModes: content.joiningModes,
        ...(ceiling === null ? {} : { maxRatePercent: ceiling }),
        ...(content.scaleMethod && { scaleMethod: content.scaleMethod }),
        ...(content.ladder && content.mechanics.includes('volume-threshold')
            ? { ladder: content.ladder }
            : {}),
    };
}
