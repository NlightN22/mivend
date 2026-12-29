import { fetchDiscountViewCounts } from './discountsList';
import { fetchMarketingCounts, BLANK_MARKETING_FILTERS } from './marketingList';
import { fetchRebateAgreementRegister } from './rebateRegister';
import { adminApi } from './client';
import {
    DiscountRegistryPageDocument,
    type RebateAgreementFilterParameter,
} from './generated/graphql';

export interface CountResult {
    total: number;
    capped: boolean;
}

const exact = (total: number): CountResult => ({ total, capped: false });

export async function countSpecialTerms(): Promise<{
    active: CountResult;
    expiring: CountResult;
    pending: CountResult;
    belowFloor: CountResult;
}> {
    const [counts, below] = await Promise.all([
        fetchDiscountViewCounts('', undefined, '', undefined, true),
        adminApi(DiscountRegistryPageDocument, {
            options: {
                take: 0,
                status: 'active',
                filter: { belowFloor: { eq: true } },
                excludeMarketing: true,
            },
        }),
    ]);
    return {
        active: exact(counts.active),
        expiring: exact(counts['expiring-soon']),
        pending: exact(counts.pending),
        belowFloor: exact(below.discountRegistryPage.totalItems),
    };
}

export async function countMarketing(): Promise<{ active: CountResult }> {
    const counts = await fetchMarketingCounts(BLANK_MARKETING_FILTERS);
    return { active: exact(counts.active) };
}

async function countAgreements(filter: RebateAgreementFilterParameter): Promise<CountResult> {
    const page = await fetchRebateAgreementRegister({
        take: 1,
        filter,
    });
    return { total: page.totalItems, capped: page.totalItemsCapped };
}

// The DateTime scalar refuses a bare date.
const dayStart = (date: Date): string => `${date.toISOString().slice(0, 10)}T00:00:00.000Z`;

export async function countRebates(now: Date = new Date()): Promise<{
    active: CountResult;
    ending: CountResult;
    drafts: CountResult;
}> {
    const end = new Date(now.getTime() + 30 * 24 * 3600 * 1000);
    const [active, ending, drafts] = await Promise.all([
        countAgreements({ status: { eq: 'active' } }),
        countAgreements({
            status: { eq: 'active' },
            periodTo: { between: { start: dayStart(now), end: dayStart(end) } },
        }),
        countAgreements({ status: { eq: 'draft' } }),
    ]);
    return { active, ending, drafts };
}
