import type {
    MechanismTemplate,
    MechanismTemplateInput,
    MechanismTemplateOptions,
} from '../api/mechanismTemplate';
import { emptyLadder, ladderFromValue, ladderToValue, type LadderForm } from './ladderForm';
import { fromMinor, toDecimal, toMinor } from './rebateDraft';

export type FieldDef = MechanismTemplateOptions['fields'][number];

export interface FieldRuleForm {
    // Empty means the template says nothing about the field.
    presence: string;
    value: string;
    min: string;
    max: string;
}

export type TemplateListKey =
    | 'mechanics'
    | 'documentKinds'
    | 'allowedRoles'
    | 'metrics'
    | 'intervals'
    | 'goalKinds'
    | 'budgetPolicies'
    | 'joiningModes';

export type TemplateForm = Record<TemplateListKey, string[]> & {
    name: string;
    purpose: string;
    controlLevel: string;
    compatibility: string;
    rules: Record<string, FieldRuleForm>;
    // Default steps of the threshold mechanic; without them the document's author types them.
    withLadder: boolean;
    ladderLocked: boolean;
    ladder: LadderForm;
};

export const emptyRule = (): FieldRuleForm => ({ presence: '', value: '', min: '', max: '' });

export const emptyTemplateForm = (): TemplateForm => ({
    name: '',
    purpose: '',
    mechanics: [],
    documentKinds: [],
    allowedRoles: [],
    metrics: [],
    intervals: [],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
    controlLevel: 'standard',
    compatibility: 'largest-benefit',
    rules: {},
    withLadder: false,
    ladderLocked: false,
    ladder: emptyLadder(),
});

const isNumeric = (type: string): boolean => ['percent', 'money', 'number'].includes(type);

// Money is typed in whole currency units and stored in minor units; other values as typed.
const show = (type: string, value: string | number | null | undefined): string => {
    if (value === null || value === undefined) return '';
    return type === 'money' ? fromMinor(Number(value)) : String(value);
};

const read = (type: string, text: string): number | null =>
    type === 'money' ? toMinor(text) : toDecimal(text, 4);

// The fields a template may describe: those of the documents it is for.
export const fieldsFor = (fields: FieldDef[], documentKinds: string[]): FieldDef[] =>
    fields.filter(f => f.documentKinds.some(k => documentKinds.includes(k)));

export const mechanicsFor = (
    options: MechanismTemplateOptions,
    documentKinds: string[],
): string[] =>
    options.mechanics.filter(m =>
        options.documentMechanics
            .filter(d => documentKinds.includes(d.documentKind))
            .every(d => d.mechanics.includes(m)),
    );

export function formFromTemplate(tpl: MechanismTemplate, fields: FieldDef[]): TemplateForm {
    const rules: Record<string, FieldRuleForm> = {};
    for (const rule of tpl.fieldRules) {
        const type = fields.find(f => f.code === rule.field)?.type ?? 'text';
        rules[rule.field] = {
            presence: rule.presence,
            value: isNumeric(type) ? show(type, rule.default) : (rule.default ?? ''),
            min: show(type, rule.min),
            max: show(type, rule.max),
        };
    }
    return {
        name: tpl.name ?? '',
        purpose: tpl.purpose ?? '',
        mechanics: [...tpl.mechanics],
        documentKinds: [...tpl.documentKinds],
        allowedRoles: [...tpl.allowedRoles],
        metrics: [...tpl.metrics],
        intervals: [...tpl.intervals],
        goalKinds: [...tpl.goalKinds],
        budgetPolicies: [...tpl.budgetPolicies],
        joiningModes: [...tpl.joiningModes],
        controlLevel: tpl.controlLevel,
        compatibility: tpl.compatibility,
        rules,
        withLadder: !!tpl.ladder,
        ladderLocked: !!tpl.ladder?.locked,
        ladder: tpl.ladder ? ladderFromValue(tpl.ladder) : emptyLadder(),
    };
}

// Null with the field's code when a typed number cannot be read.
export function formToInput(
    form: TemplateForm,
    fields: FieldDef[],
): { input: MechanismTemplateInput } | { unreadable: string } {
    const fieldRules: MechanismTemplateInput['fieldRules'] = [];
    for (const def of fieldsFor(fields, form.documentKinds)) {
        const rule = form.rules[def.code];
        if (!rule?.presence) continue;
        const numeric = isNumeric(def.type);
        const parsed = [rule.value, rule.min, rule.max].map(text =>
            numeric && text.trim() !== '' ? read(def.type, text) : null,
        );
        const texts = numeric ? [rule.value, rule.min, rule.max] : [];
        if (texts.some((text, i) => text.trim() !== '' && parsed[i] === null)) {
            return { unreadable: def.code };
        }
        const [value, min, max] = parsed;
        fieldRules.push({
            field: def.code,
            presence: rule.presence,
            default: numeric ? (value === null ? null : String(value)) : rule.value.trim() || null,
            min,
            max,
        });
    }
    const withLadder = form.withLadder && form.mechanics.includes('volume-threshold');
    const ladder = withLadder ? ladderToValue(form.ladder) : null;
    if (withLadder && !ladder) return { unreadable: 'ladder' };
    const rebate = form.mechanics.includes('rebate');
    const program = form.documentKinds.includes('rebate-program');
    return {
        input: {
            name: form.name.trim() || null,
            purpose: form.purpose.trim() || null,
            mechanics: form.mechanics,
            documentKinds: form.documentKinds,
            allowedRoles: form.allowedRoles,
            fieldRules,
            controlLevel: form.controlLevel,
            compatibility: form.compatibility,
            metrics: rebate ? form.metrics : [],
            intervals: rebate ? form.intervals : [],
            goalKinds: program ? form.goalKinds : [],
            budgetPolicies: program ? form.budgetPolicies : [],
            joiningModes: program ? form.joiningModes : [],
            ladder: ladder ? { ...ladder, locked: form.ladderLocked } : null,
        },
    };
}

// `mechanismTemplate.CODE:ISSUE,ISSUE` from the server.
export function parseTemplateError(message: string): { code: string; issues: string[] } | null {
    const match = /mechanismTemplate\.([A-Z_]+)(?::([A-Z_,]+))?/.exec(message);
    return match ? { code: match[1], issues: match[2]?.split(',') ?? [] } : null;
}
