import {
    conditionsToQuery,
    groupToken,
    type FilterCondition,
} from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

export const SPECIAL_TERMS_ROUTE = '/commercial-terms/special-terms';
export const MARKETING_ROUTE = '/commercial-terms/marketing';
export const SPECIAL_TERMS_NEW_ROUTE_NAME = 'special-terms-new';
export const LIVE_TERM_STATUSES = ['active', 'expiring-soon'];
export const ENDED_TERM_STATUSES = ['expired', 'stopped', 'rejected'];
export const LIVE_MARKETING_STATUSES = ['active', 'expiring-soon', 'pending'];

const conditions = (id: string, name: string, statuses: string[]): FilterCondition[] => [
    { columnKey: 'partner', operator: 'in', value: [groupToken(id, name)] },
    { columnKey: 'status', operator: 'in', value: statuses },
];

export function partnerTermsLink(id: string, name: string): string {
    const filters = conditionsToQuery(conditions(id, name, LIVE_TERM_STATUSES));
    return `${SPECIAL_TERMS_ROUTE}?${new URLSearchParams({ filters }).toString()}`;
}

export function partnerTermsHistoryLink(id: string, name: string): string {
    const filters = conditionsToQuery(conditions(id, name, ENDED_TERM_STATUSES));
    return `${SPECIAL_TERMS_ROUTE}?${new URLSearchParams({ filters }).toString()}`;
}

export function partnerMarketingLink(id: string, name: string): string {
    const mfilters = conditionsToQuery(conditions(id, name, LIVE_MARKETING_STATUSES));
    return `${MARKETING_ROUTE}?${new URLSearchParams({ mfilters }).toString()}`;
}

export function contractTermsLink(contractNumber: string): string {
    const filters = conditionsToQuery([
        { columnKey: 'contract', operator: 'eq', value: contractNumber },
        { columnKey: 'status', operator: 'in', value: LIVE_TERM_STATUSES },
    ]);
    return `${SPECIAL_TERMS_ROUTE}?${new URLSearchParams({ filters }).toString()}`;
}
