import { adminApi } from './client';
import { CommitmentCategoriesDocument } from './generated/graphql';
import type { RangeOption } from './territoryProduct';

const SEARCH_TAKE = 30;
const SLUG_PREFIX = 'cat-';

// The commitment stores the ERP id: the slug of a category collection without its prefix.
const erpIdOf = (slug: string): string => slug.slice(SLUG_PREFIX.length);

// The root collection comes first in the breadcrumbs and the collection itself last.
export function categoryOption(c: {
    slug: string;
    name: string;
    breadcrumbs: Array<{ name: string }>;
}): RangeOption {
    const path = c.breadcrumbs
        .slice(1, -1)
        .map(b => b.name)
        .join(' / ');
    return {
        id: erpIdOf(c.slug),
        label: path ? `${path} / ${c.name}` : c.name,
        name: c.name,
        path,
        depth: Math.max(c.breadcrumbs.length - 2, 0),
    };
}

async function find(filter: Record<string, unknown>, take: number): Promise<RangeOption[]> {
    const { collections } = await adminApi(CommitmentCategoriesDocument, {
        options: { filter, take },
    });
    return collections.items.map(categoryOption);
}

export function searchCategories(search: string): Promise<RangeOption[]> {
    return find({ slug: { startsWith: SLUG_PREFIX }, name: { contains: search } }, SEARCH_TAKE);
}

export function categoriesByIds(erpIds: string[]): Promise<RangeOption[]> {
    if (!erpIds.length) return Promise.resolve([]);
    return find({ slug: { in: erpIds.map(id => `${SLUG_PREFIX}${id}`) } }, erpIds.length);
}
