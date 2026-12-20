import { describe, expect, it } from 'vitest';
import type { MechanismTemplateRow } from '../../api/mechanismTemplate';
import { metricRows, parameterRows } from '../../components/settings/setupCatalogRows';
import en from '../../i18n/en/setupCatalogs';
import ru from '../../i18n/ru/setupCatalogs';

const label = (group: string, code: string): string => `${group}.${code}`;
const tpl = (key: string, status: string, metrics: string[]): MechanismTemplateRow =>
    ({ key, status, metrics }) as unknown as MechanismTemplateRow;

function keys(value: unknown, prefix = ''): string[] {
    if (typeof value !== 'object' || value === null) return [prefix];
    return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('setup catalogue rows', () => {
    it('marks the calculated metrics and lists the published and draft templates that use them', () => {
        const rows = metricRows(
            { metrics: ['turnover', 'frequency'], calculatedMetrics: ['turnover'] },
            [
                tpl('a', 'published', ['turnover']),
                tpl('b', 'draft', ['turnover']),
                tpl('c', 'retired', ['turnover']),
            ],
            label,
            t => t.key,
            c => (c ? 'yes' : 'no'),
        );
        expect(rows).toEqual([
            expect.objectContaining({
                id: 'turnover',
                calculated: true,
                state: 'yes',
                templates: 'a, b (status.draft)',
            }),
            expect.objectContaining({
                id: 'frequency',
                calculated: false,
                state: 'no',
                templates: '—',
            }),
        ]);
    });

    it('flattens the calculation parameters with their kind', () => {
        const rows = parameterRows(
            {
                intervals: ['month'],
                goalKinds: ['threshold'],
                budgetPolicies: [],
                joiningModes: ['manager'],
            },
            label,
            k => k,
        );
        expect(rows.map(r => r.id)).toEqual([
            'interval:month',
            'goalKind:threshold',
            'joiningMode:manager',
        ]);
    });

    it('has the same keys in en and ru', () => {
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
