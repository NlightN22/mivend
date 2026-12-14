import { resolve } from 'path';
import { describe, expect, it } from 'vitest';
import {
    codeLabeler,
    type CodeLabel,
    filterCatalogRows,
    rebateTemplateRows,
    scopeSliceRows,
} from '../../components/settings/commercialCatalogRows';
import en from '../../i18n/en/settingsCommercial';
import ru from '../../i18n/ru/settingsCommercial';

interface ServerSlice {
    key: string;
    nameKey: string;
    subject: string;
    context: string;
    valueType: string;
    unit: string | null;
    operators: readonly string[];
    source: string;
    access: string | null;
    freshness: string;
    freshnessMaxAgeHours: number | null;
    missingMeaning: string;
}
interface ServerTemplate {
    key: string;
    definition: {
        kind?: string;
        metrics: string[];
        intervals: string[];
        goalKinds?: string[];
        budgetPolicies?: string[];
        joiningModes?: string[];
    };
}

// A computed path keeps the server sources out of the portal's type-check.
const serverModule = <T>(path: string): Promise<T> =>
    import(/* @vite-ignore */ resolve(__dirname, '../../../../plugins', path)) as Promise<T>;
const { SLICES } = await serverModule<{ SLICES: ServerSlice[] }>(
    'commercial-scope/src/slices/slice-registry.ts',
);
const { REBATE_TEMPLATES } = await serverModule<{ REBATE_TEMPLATES: ServerTemplate[] }>(
    'rebate/src/rebate-template-catalog.ts',
);

const lookup = (catalogue: unknown, path: string): string | null => {
    let node: unknown = { settingsCommercial: catalogue };
    for (const part of path.split('.')) node = (node as Record<string, unknown>)?.[part];
    return typeof node === 'string' ? node : null;
};
const labeler = (catalogue: unknown): CodeLabel =>
    codeLabeler(
        key => lookup(catalogue, key)!,
        key => lookup(catalogue, key) !== null,
    );

describe('commercial settings catalogues', () => {
    it.each([
        ['en', en],
        ['ru', ru],
    ])('translates every code of the server catalogues in %s', (_lang, catalogue) => {
        const missing: string[] = [];
        const need = (group: string, code: string): void => {
            if (lookup(catalogue, `settingsCommercial.${group}.${code}`) === null)
                missing.push(`${group}.${code}`);
        };
        for (const def of SLICES) {
            need('slice', def.key);
            need('subject', def.subject);
            need('context', def.context);
            need('valueType', def.valueType);
            need('freshness', def.freshness);
            need('missingMeaning', def.missingMeaning);
            def.operators.forEach(code => need('operator', code));
            if (def.unit) need('unit', def.unit);
            if (def.access) need('access', def.access);
        }
        for (const { key, definition } of REBATE_TEMPLATES) {
            need('templateName', key);
            need('kind', definition.kind ?? 'agreement');
            definition.metrics.forEach(code => need('metric', code));
            definition.intervals.forEach(code => need('interval', code));
            definition.goalKinds?.forEach(code => need('goalKind', code));
            definition.budgetPolicies?.forEach(code => need('budgetPolicy', code));
            definition.joiningModes?.forEach(code => need('joiningMode', code));
        }
        expect(missing).toEqual([]);
    });

    it('shows an unknown code as it is and a dash for an empty list', () => {
        const [row] = rebateTemplateRows(
            [
                {
                    uuid: 'u1',
                    key: 'new-template',
                    version: 2,
                    nameKey: 'x',
                    kind: 'agreement',
                    metrics: ['volume'],
                    intervals: ['month', 'year'],
                    goalKinds: [],
                    budgetPolicies: [],
                    joiningModes: [],
                },
            ],
            labeler(en),
        );
        expect(row).toMatchObject({
            name: 'new-template',
            metrics: 'volume',
            intervals: 'Monthly, Yearly',
            goalKinds: '—',
        });
    });

    it('translates a slice and searches by the translated name within the chip', () => {
        const rows = scopeSliceRows(
            SLICES.map(def => ({ ...def, operators: [...def.operators], definitionVersion: 1 })),
            labeler(ru),
        );
        expect(rows.find(r => r.id === 'counterparty.creditLimit')).toMatchObject({
            name: 'Кредитный лимит',
            operators: 'больше, не меньше, меньше, не больше, между',
            access: 'Просмотр кредита контрагента',
        });
        const found = filterCatalogRows(rows, ' груп ', 'partner', r => r.subjectCode);
        expect(found.map(r => r.id)).toEqual(['partner.group']);
        expect(filterCatalogRows(rows, '', 'all', r => r.subjectCode)).toHaveLength(SLICES.length);
    });
});
