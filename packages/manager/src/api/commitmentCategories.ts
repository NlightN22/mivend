import { adminApi } from './client';
import { CommitmentCategoriesDocument } from './generated/graphql';
import type { RangeOption } from './territoryProduct';

const SEARCH_TAKE = 30;
const SLUG_PREFIX = 'cat-';

// The commitment stores the ERP id: the slug of a category collection without its prefix.
const erpIdOf = (slug: string): string => slug.slice(SLUG_PREFIX.length);

// The root collection comes first in the breadcrumbs and carries no information.
const pathOf = (breadcrumbs: Array<{ name: string }>, name: string): string =>
    breadcrumbs
        .slice(1)
        .map(b => b.name)
        .join(' › ') || name;

async function find(filter: Record<string, unknown>, take: number): Promise<RangeOption[]> {
    const { collections } = await adminApi(CommitmentCategoriesDocument, {
        options: { filter, take },
    });
    return collections.items.map(c => ({
        id: erpIdOf(c.slug),
        label: pathOf(c.breadcrumbs, c.name),
    }));
}

export function searchCategories(search: string): Promise<RangeOption[]> {
    return find({ slug: { startsWith: SLUG_PREFIX }, name: { contains: search } }, SEARCH_TAKE);
}

export function categoriesByIds(erpIds: string[]): Promise<RangeOption[]> {
    if (!erpIds.length) return Promise.resolve([]);
    return find({ slug: { in: erpIds.map(id => `${SLUG_PREFIX}${id}`) } }, erpIds.length);
}
