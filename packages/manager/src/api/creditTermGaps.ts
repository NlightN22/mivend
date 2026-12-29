import { adminApi } from './client';
import {
    CreditTermGapsPageDocument,
    type CreditTermGapFilterParameter,
    type CreditTermGapsPageQuery,
} from './generated/graphql';

export type CreditTermGapItem = CreditTermGapsPageQuery['creditTermGaps']['items'][number];

export const CREDIT_TERM_GAP_CODES = [
    'days-empty',
    'main-over-counterparty',
    'days-over-partner',
    'no-distribution',
] as const;

export const creditTermGapKey = (code: string): string =>
    `partners.defects.creditTerms.gap.${code}`;

const PAGE = 50;
const EXPORT_PAGES = 40;

export async function fetchCreditTermGaps(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<CreditTermGapsPageQuery['creditTermGaps']> {
    return (
        await adminApi(CreditTermGapsPageDocument, {
            filter: filter as CreditTermGapFilterParameter,
            take,
            skip,
        })
    ).creditTermGaps;
}

// The export is the filtered list read page by page, at most EXPORT_PAGES pages.
export async function fetchAllCreditTermGaps(
    filter: Record<string, unknown>,
): Promise<{ items: CreditTermGapItem[]; truncated: boolean }> {
    const items: CreditTermGapItem[] = [];
    for (let page = 0; page < EXPORT_PAGES; page++) {
        const result = await fetchCreditTermGaps(filter, PAGE, page * PAGE);
        items.push(...result.items);
        if (items.length >= result.totalItems) return { items, truncated: false };
    }
    return { items, truncated: true };
}
