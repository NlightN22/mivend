import type { SettingsRebateTemplate, SettingsScopeSlice } from '../../api/commercialSettings';

// Translates a server code under `settingsCommercial.<group>`; an unknown code stays as it is.
export type CodeLabel = (group: string, code: string) => string;

export function codeLabeler(t: (key: string) => string, te: (key: string) => boolean): CodeLabel {
    return (group, code) => {
        const key = `settingsCommercial.${group}.${code}`;
        return te(key) ? t(key) : code;
    };
}

export interface RebateTemplateRow {
    [key: string]: unknown;
    id: string;
    name: string;
    kindCode: string;
    kind: string;
    metrics: string;
    intervals: string;
    goalKinds: string;
    budgetPolicies: string;
    joiningModes: string;
    version: number;
}

export interface ScopeSliceRow {
    [key: string]: unknown;
    id: string;
    name: string;
    subjectCode: string;
    subject: string;
    context: string;
    valueType: string;
    operators: string;
    unit: string;
    freshness: string;
    maxAge: number | null;
    missingMeaning: string;
    access: string;
    version: number;
}

const EMPTY = '—';

const list = (label: CodeLabel, group: string, codes: readonly string[]): string =>
    codes.map(code => label(group, code)).join(', ') || EMPTY;

export function rebateTemplateRows(
    templates: readonly SettingsRebateTemplate[],
    label: CodeLabel,
): RebateTemplateRow[] {
    return templates.map(tpl => ({
        id: tpl.uuid,
        name: label('templateName', tpl.key),
        kindCode: tpl.kind,
        kind: label('kind', tpl.kind),
        metrics: list(label, 'metric', tpl.metrics),
        intervals: list(label, 'interval', tpl.intervals),
        goalKinds: list(label, 'goalKind', tpl.goalKinds),
        budgetPolicies: list(label, 'budgetPolicy', tpl.budgetPolicies),
        joiningModes: list(label, 'joiningMode', tpl.joiningModes),
        version: tpl.version,
    }));
}

export function scopeSliceRows(
    slices: readonly SettingsScopeSlice[],
    label: CodeLabel,
): ScopeSliceRow[] {
    return slices.map(def => ({
        id: def.key,
        name: label('slice', def.key),
        subjectCode: def.subject,
        subject: label('subject', def.subject),
        context: label('context', def.context),
        valueType: label('valueType', def.valueType),
        operators: list(label, 'operator', def.operators),
        unit: def.unit ? label('unit', def.unit) : EMPTY,
        freshness: label('freshness', def.freshness),
        maxAge: def.freshnessMaxAgeHours,
        missingMeaning: label('missingMeaning', def.missingMeaning),
        access: def.access ? label('access', def.access) : EMPTY,
        version: def.definitionVersion,
    }));
}

export function filterCatalogRows<R extends { name: string }>(
    rows: readonly R[],
    search: string,
    view: string,
    viewOf: (row: R) => string,
): R[] {
    const needle = search.trim().toLocaleLowerCase();
    return rows.filter(
        row =>
            (view === 'all' || viewOf(row) === view) &&
            row.name.toLocaleLowerCase().includes(needle),
    );
}
