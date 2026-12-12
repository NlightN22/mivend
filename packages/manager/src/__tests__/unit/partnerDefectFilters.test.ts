import { describe, expect, it } from 'vitest';
import {
    buildPortalUserColumns,
    buildSiteDefectColumns,
    buildUnmanagedColumns,
} from '../../components/partners/defectColumns';
import { buildSimilarNameColumns } from '../../components/partners/similarNamesColumns';
import { buildTaxIdDefectColumns } from '../../components/partners/taxIdDefectsColumns';
import { worklistFilter } from '../../composables/usePagedWorklist';
import enDefects from '../../i18n/en/partnerDefects';
import ruDefects from '../../i18n/ru/partnerDefects';

const BUILDERS = {
    unmanaged: [buildUnmanagedColumns, 'counterpartyName'],
    portalUsers: [buildPortalUserColumns, 'shortName'],
    sites: [buildSiteDefectColumns, 'counterpartyName'],
    taxId: [buildTaxIdDefectColumns, 'shortName'],
    similar: [buildSimilarNameColumns, 'counterpartyName'],
} as const;

describe('the group filter of the data quality worklists', () => {
    it.each(Object.entries(BUILDERS))(
        '%s: the group column takes the group operators',
        (_, [build, field]) => {
            const group = build().find(c => c.field === 'group');
            expect(group).toMatchObject({
                filterType: 'reference',
                filterOperators: ['inGroup', 'notInGroup'],
                filterField: field,
            });
        },
    );

    it.each(Object.entries(BUILDERS))(
        '%s: a picked group is sent by id on the list field',
        (_, [build, field]) => {
            const columns = build();
            const picked = worklistFilter(
                [{ columnKey: 'group', operator: 'inGroup', value: ['7:Wholesale / East'] }],
                columns,
            );
            expect(picked).toEqual({ [field]: { inGroup: ['7'] } });
            const excluded = worklistFilter(
                [{ columnKey: 'group', operator: 'notInGroup', value: ['3:Retail'] }],
                columns,
            );
            expect(excluded).toEqual({ [field]: { notInGroup: ['3'] } });
        },
    );

    it('sends nothing without a condition', () => {
        expect(worklistFilter([], buildUnmanagedColumns())).toEqual({});
    });
});

describe('the unmanaged partners columns', () => {
    it('show the group and the ERP managers next to the partner', () => {
        const fields = buildUnmanagedColumns().map(c => c.field);
        expect(fields).toEqual(['name', 'number', 'group', 'erpManagers', 'counterparties']);
    });
});

describe('the similar names columns', () => {
    it('list the group next to the partner and send the list fields to the server', () => {
        const columns = buildSimilarNameColumns();
        expect(columns.map(c => c.field)).toEqual([
            'name',
            'groupKey',
            'groupSize',
            'number',
            'responsible',
            'taxIds',
            'counterparties',
            'group',
            'createdAt',
        ]);
        const filter = worklistFilter(
            [
                { columnKey: 'groupSize', operator: 'gte', value: '3' },
                { columnKey: 'taxIds', operator: 'contains', value: '7700' },
            ],
            columns,
        );
        expect(filter).toEqual({ groupSize: { gte: 3 }, inn: { contains: '7700' } });
    });
});

describe('data quality labels', () => {
    it('have the same keys in both languages', () => {
        const keys = (o: object, p = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`],
            );
        expect(keys(ruDefects)).toEqual(keys(enDefects));
    });
});
