import type { MarketingActivityDetail } from '../api/marketing';

export const MARKETING_CARD_SECTIONS = [
    'main',
    'participants',
    'mechanics',
    'economics',
    'publication',
    'approval',
    'results',
] as const;
export type MarketingCardSection = (typeof MARKETING_CARD_SECTIONS)[number];

const UNDECIDED = new Set(['pending', 'returned']);

// A section counts as filled when the data it summarises exists; nothing is computed here.
export function filledSections(a: MarketingActivityDetail): Record<MarketingCardSection, boolean> {
    return {
        main: !!a.goal,
        participants: a.scope === 'all' || (a.counterpartyIds?.length ?? 0) > 0,
        mechanics: a.percent > 0 && !!a.productGroup,
        economics: a.budget !== null,
        publication: a.publishedToClient,
        approval: !UNDECIDED.has(a.status),
        results: false,
    };
}
