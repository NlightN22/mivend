import type {
    RebateParticipantRules,
    RebateRuleCriterion,
    RebateRuleGroup,
} from '@mivend/plugin-rebate';

// What the approver reads is Russian words, never keys or ids.
const TEMPLATE_NAMES: Record<string, string> = {
    'rebate-turnover': 'Ретробонус за оборот',
    'rebate-turnover-progressive': 'Ретробонус за оборот, прогрессивная шкала',
    'rebate-program-turnover': 'Программа по обороту',
    'rebate-volume': 'Ретробонус за объём',
    'rebate-fulfilment': 'Ретробонус за выполнение обязательства',
    'rebate-program-volume': 'Программа по объёму',
    'rebate-program-growth': 'Программа по росту',
};
const SLICE_TITLES: Record<string, string> = {
    all: 'Все партнёры',
    'partner.member': 'Партнёр',
    'partner.status': 'Статус партнёра',
    'partner.group': 'Группа контрагентов',
};
const STATUS_WORDS: Record<string, string> = { active: 'Активный', inactive: 'Неактивный' };
const COMPARISONS: Record<string, 'in' | 'not-in' | 'equals'> = {
    in: 'in',
    notIn: 'not-in',
    eq: 'equals',
};
const BASE_SOURCES: Record<string, string> = {
    previous: 'Оборот предыдущего периода по статистике продаж',
    'year-before': 'Оборот за тот же период прошлого года по статистике продаж',
};
const MAX_VALUES = 200;

export const baseSourcePhrase = (basePeriod: string): string =>
    BASE_SOURCES[basePeriod] ?? 'Оборот базового периода по статистике продаж';

export const templateName = (key: string, ownName: string | null): string =>
    (ownName?.trim() || TEMPLATE_NAMES[key] || 'Шаблон ретробонуса').slice(0, 200);

export interface ConditionCriterion {
    title: string;
    comparison: 'in' | 'not-in' | 'equals' | null;
    values: string[];
    valuesTotal: number;
    exclude: boolean;
}

export interface ScopeConditions {
    match: 'all' | 'any';
    criteria: ConditionCriterion[];
    groups: Array<{ match: 'all' | 'any'; criteria: ConditionCriterion[] }>;
}

function criterion(rule: RebateRuleCriterion): ConditionCriterion | null {
    const title = SLICE_TITLES[rule.sliceKey];
    const words =
        rule.sliceKey === 'partner.status' ? rule.values.map(v => STATUS_WORDS[v]) : rule.values;
    if (!title || words.some(w => !w)) return null;
    return {
        title,
        comparison: rule.sliceKey === 'all' ? null : (COMPARISONS[rule.operator] ?? null),
        values: words.slice(0, MAX_VALUES).map(w => w.slice(0, 200)),
        valuesTotal: words.length,
        exclude: rule.exclude,
    };
}

// Null when any criterion has no words: a partial set of conditions would mislead the approver.
export function scopeConditions(rules: RebateParticipantRules | null): ScopeConditions | null {
    if (!rules) return null;
    let unknown = false;
    const words = (group: RebateRuleGroup): ConditionCriterion[] =>
        group.criteria.map(rule => {
            const found = criterion(rule);
            if (!found) unknown = true;
            return found as ConditionCriterion;
        });
    const result = {
        match: rules.match,
        criteria: words(rules),
        groups: rules.groups.map(g => ({ match: g.match, criteria: words(g) })),
    };
    const fits =
        result.criteria.length <= 30 &&
        result.groups.length <= 20 &&
        result.groups.every(g => g.criteria.length <= 30);
    return unknown || !fits ? null : result;
}
