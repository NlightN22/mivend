import { describe, expect, it } from 'vitest';
import { categoryOption } from '../../api/commitmentCategories';

const crumb = (name: string): { name: string } => ({ name });

describe('categoryOption', () => {
    it('keeps the ERP id, the ancestor path and the depth, leaving the root out', () => {
        expect(
            categoryOption({
                slug: 'cat-77',
                name: 'Filters',
                breadcrumbs: [crumb('Root'), crumb('Parts'), crumb('Trucks'), crumb('Filters')],
            }),
        ).toEqual({
            id: '77',
            label: 'Parts / Trucks / Filters',
            name: 'Filters',
            path: 'Parts / Trucks',
            depth: 2,
        });
    });

    it('tells one name at two levels apart', () => {
        const top = categoryOption({
            slug: 'cat-1',
            name: 'Filters',
            breadcrumbs: [crumb('Root'), crumb('Filters')],
        });
        const nested = categoryOption({
            slug: 'cat-2',
            name: 'Filters',
            breadcrumbs: [crumb('Root'), crumb('Parts'), crumb('Filters')],
        });
        expect([top.path, top.depth, nested.path, nested.depth]).toEqual(['', 0, 'Parts', 1]);
        expect(top.label).not.toBe(nested.label);
    });
});
