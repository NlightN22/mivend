import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import {
    filterTemplateRows,
    mechanismTemplateRows,
} from '../../components/settings/mechanismTemplateRows';
import en from '../../i18n/en/mechanismTemplate';
import ru from '../../i18n/ru/mechanismTemplate';
import {
    emptyTemplateForm,
    formToInput,
    parseTemplateError,
    type FieldDef,
} from '../../utils/mechanismTemplate';

type Codes = Record<string, string[]> & {
    TEMPLATE_FIELDS: FieldDef[];
};

// A computed path keeps the server sources out of the portal's type-check.
const serverModule = <T>(path: string): Promise<T> =>
    import(
        /* @vite-ignore */ resolve(__dirname, '../../../../plugins/rebate/src/templates', path)
    ) as Promise<T>;
const codes = await serverModule<Codes>('mechanism-template-codes.ts');
const { MECHANISM_TEMPLATE_CATALOG } = await serverModule<{
    MECHANISM_TEMPLATE_CATALOG: Array<{ key: string }>;
}>('mechanism-template-catalog.ts');

const fields: FieldDef[] = [
    { code: 'ratePercent', type: 'percent', documentKinds: ['rebate-agreement'], mandatory: true },
    { code: 'limitAmount', type: 'money', documentKinds: ['rebate-agreement'], mandatory: false },
];

describe('mechanism templates in the portal', () => {
    it.each([
        ['en', en],
        ['ru', ru],
    ])('translates every server code and built-in template in %s', (_lang, messages) => {
        const groups: Record<string, string[]> = {
            documentKind: codes.DOCUMENT_KINDS,
            mechanic: codes.MECHANICS,
            presence: codes.PRESENCES,
            controlLevel: codes.CONTROL_LEVELS,
            compatibility: codes.COMPATIBILITIES,
            metric: codes.METRICS,
            interval: codes.INTERVALS,
            goalKind: codes.GOAL_KINDS,
            budgetPolicy: codes.BUDGET_POLICIES,
            joiningMode: codes.JOINING_MODES,
            field: codes.TEMPLATE_FIELDS.map(f => f.code),
        };
        const missing = Object.entries(groups).flatMap(([group, values]) =>
            values
                .filter(v => !(v in (messages.codes as Record<string, object>)[group]))
                .map(v => `${group}.${v}`),
        );
        for (const { key } of MECHANISM_TEMPLATE_CATALOG) {
            if (!(key in messages.names)) missing.push(`names.${key}`);
        }
        expect(missing).toEqual([]);
    });

    it('sends money in minor units and only the settings of the chosen documents', () => {
        const form = {
            ...emptyTemplateForm(),
            name: ' Bonus ',
            documentKinds: ['rebate-agreement'],
            mechanics: ['rebate'],
            goalKinds: ['threshold'],
            rules: {
                limitAmount: { presence: 'optional', value: '1 500,5', min: '', max: '2000' },
                ratePercent: { presence: '', value: '3', min: '', max: '' },
                giftQuantity: { presence: 'required', value: '1', min: '', max: '' },
            },
        };
        expect(formToInput(form, fields)).toMatchObject({
            input: {
                name: 'Bonus',
                goalKinds: [],
                fieldRules: [{ field: 'limitAmount', default: '150050', min: null, max: 200000 }],
            },
        });
        form.rules.limitAmount.max = 'a lot';
        expect(formToInput(form, fields)).toEqual({ unreadable: 'limitAmount' });
    });

    it('reads the server refusal', () => {
        expect(parseTemplateError('mechanismTemplate.INVALID:METRIC_MISSING,NAME_INVALID')).toEqual(
            {
                code: 'INVALID',
                issues: ['METRIC_MISSING', 'NAME_INVALID'],
            },
        );
        expect(parseTemplateError('boom')).toBeNull();
    });

    it('finds a template by name or by the number as shown, within the status chip', () => {
        const base = {
            key: 'k',
            documentKinds: [],
            mechanics: [],
            allowedRoles: [],
            controlLevel: 'standard',
            version: 1,
        };
        const rows = mechanismTemplateRows(
            [
                { ...base, uuid: 'a', name: 'Alpha', number: '1000000001', status: 'draft' },
                { ...base, uuid: 'b', name: 'Beta', number: '1000000002', status: 'published' },
            ] as never,
            {
                templateName: t => t.name!,
                code: (_g, c) => c,
                list: () => '',
                roleName: c => c,
                number: n => `${n.slice(0, 3)}-${n.slice(3)}`,
            },
        );
        expect(filterTemplateRows(rows, 'alp', 'all').map(r => r.id)).toEqual(['a']);
        expect(filterTemplateRows(rows, '100-0000002', 'all').map(r => r.id)).toEqual(['b']);
        expect(filterTemplateRows(rows, '', 'draft').map(r => r.id)).toEqual(['a']);
    });
});
