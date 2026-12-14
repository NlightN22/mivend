import { conditionsToQuery } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';

export const SPECIAL_TERMS_ROUTE = '/commercial-terms/special-terms';
export const SPECIAL_TERMS_NEW_ROUTE_NAME = 'special-terms-new';
export const LIVE_TERM_STATUSES = ['active', 'expiring-soon'];

export function partnerTermsLink(names: string[]): string {
    if (!names.length) return SPECIAL_TERMS_ROUTE;
    const filters = conditionsToQuery([
        { columnKey: 'customer', operator: 'in', value: names },
        { columnKey: 'status', operator: 'in', value: LIVE_TERM_STATUSES },
    ]);
    return `${SPECIAL_TERMS_ROUTE}?${new URLSearchParams({ filters }).toString()}`;
}
