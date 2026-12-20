import type { MechanismTemplateOptions, MechanismTemplateRow } from '../../api/mechanismTemplate';

export interface MetricRow {
    [key: string]: unknown;
    id: string;
    name: string;
    calculated: boolean;
    state: string;
    templates: string;
}

export interface ParameterRow {
    [key: string]: unknown;
    id: string;
    name: string;
    kind: string;
    kindLabel: string;
}

export const PARAMETER_KINDS = ['interval', 'goalKind', 'budgetPolicy', 'joiningMode'] as const;

type Label = (group: string, code: string) => string;

export function metricRows(
    options: Pick<MechanismTemplateOptions, 'metrics' | 'calculatedMetrics'>,
    templates: readonly MechanismTemplateRow[],
    label: Label,
    templateName: (tpl: MechanismTemplateRow) => string,
    stateLabel: (calculated: boolean) => string,
): MetricRow[] {
    return options.metrics.map(code => {
        const calculated = options.calculatedMetrics.includes(code);
        const names = templates
            .filter(tpl => tpl.status !== 'retired' && tpl.metrics.includes(code))
            .map(tpl =>
                tpl.status === 'draft'
                    ? `${templateName(tpl)} (${label('status', 'draft')})`
                    : templateName(tpl),
            )
            .sort((a, b) => a.localeCompare(b));
        return {
            id: code,
            name: label('metric', code),
            calculated,
            state: stateLabel(calculated),
            templates: names.join(', ') || '—',
        };
    });
}

export function parameterRows(
    options: Pick<
        MechanismTemplateOptions,
        'intervals' | 'goalKinds' | 'budgetPolicies' | 'joiningModes'
    >,
    label: Label,
    kindLabel: (kind: string) => string,
): ParameterRow[] {
    const codes: Record<(typeof PARAMETER_KINDS)[number], readonly string[]> = {
        interval: options.intervals,
        goalKind: options.goalKinds,
        budgetPolicy: options.budgetPolicies,
        joiningMode: options.joiningModes,
    };
    return PARAMETER_KINDS.flatMap(kind =>
        codes[kind].map(code => ({
            id: `${kind}:${code}`,
            name: label(kind, code),
            kind,
            kindLabel: kindLabel(kind),
        })),
    );
}
