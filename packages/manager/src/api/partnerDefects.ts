import { adminApi } from './client';
import { fetchTaxIdDefects } from './taxIdDefects';
import { fetchNotReadyCounterparties } from './notReadyCounterparties';
import { fetchBranchlessCounterparties } from './branchlessCounterparties';
import { fetchCreditTermGaps } from './creditTermGaps';
import { fetchContractDefectCount } from './contractDefects';
import { fetchSiteDefects } from './partnerSites';
import {
    PortalUsersWithoutPartnerPageDocument,
    ReportingHierarchyGapsPageDocument,
    SimilarNamePartnersPageDocument,
    UnmanagedPartnersPageDocument,
    type CounterpartyFilterParameter,
    type PartnerFilterParameter,
    type PortalUsersWithoutPartnerPageQuery,
    type ReportingHierarchyGapsPageQuery,
    type SimilarNamePartnerFilterParameter,
    type SimilarNamePartnersPageQuery,
    type UnmanagedPartnersPageQuery,
} from './generated/graphql';

export type UnmanagedPartnerItem =
    UnmanagedPartnersPageQuery['partnersWithoutManager']['items'][number];
export type PortalUserWithoutPartnerItem =
    PortalUsersWithoutPartnerPageQuery['portalUsersWithoutPartner']['items'][number];
export type SimilarNamePartnerItem =
    SimilarNamePartnersPageQuery['similarNamePartners']['items'][number];
export type ReportingGapItem =
    ReportingHierarchyGapsPageQuery['reportingHierarchyGaps']['items'][number];
export type DefectTab =
    | 'unmanaged'
    | 'portal-users'
    | 'tax-id'
    | 'not-ready'
    | 'sites'
    | 'similar'
    | 'hierarchy'
    | 'credit-terms'
    | 'contracts'
    | 'branchless';

export const DEFECT_TABS: readonly DefectTab[] = [
    'unmanaged',
    'portal-users',
    'tax-id',
    'not-ready',
    'sites',
    'similar',
    'hierarchy',
    'credit-terms',
    'contracts',
    'branchless',
];

// Each tab needs the rights of the query behind it; ReadPartners is the entry right of the page.
export function visibleDefectTabs(has: (permission: string) => boolean): DefectTab[] {
    return DEFECT_TABS.filter(tab => {
        if (tab === 'portal-users') return has('ManageCounterpartyPortalAccess');
        if (tab === 'hierarchy') return has('ManageAccessControl');
        if (tab === 'credit-terms') return has('ReadCounterpartyCredit');
        if (tab === 'tax-id' || tab === 'not-ready' || tab === 'contracts' || tab === 'branchless')
            return has('ReadCounterparty');
        return true;
    });
}

export function tabFromQuery(value: unknown, allowed: readonly DefectTab[]): DefectTab {
    const tab = Array.isArray(value) ? value[0] : value;
    return allowed.find(t => t === tab) ?? allowed[0] ?? 'unmanaged';
}

const KNOWN_ROLES = new Set(['client_admin', 'buyer', 'accountant', 'observer']);

export function portalRoleKey(role: string | null): string | null {
    return role && KNOWN_ROLES.has(role) ? `customers.portalUsers.roles.${role}` : null;
}

export async function fetchUnmanagedPartners(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<UnmanagedPartnersPageQuery['partnersWithoutManager']> {
    return (
        await adminApi(UnmanagedPartnersPageDocument, {
            filter: filter as PartnerFilterParameter,
            take,
            skip,
        })
    ).partnersWithoutManager;
}

export async function fetchPortalUsersWithoutPartner(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<PortalUsersWithoutPartnerPageQuery['portalUsersWithoutPartner']> {
    return (
        await adminApi(PortalUsersWithoutPartnerPageDocument, {
            filter: filter as CounterpartyFilterParameter,
            take,
            skip,
        })
    ).portalUsersWithoutPartner;
}

export async function fetchSimilarNamePartners(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<SimilarNamePartnersPageQuery['similarNamePartners']> {
    return (
        await adminApi(SimilarNamePartnersPageDocument, {
            filter: filter as SimilarNamePartnerFilterParameter,
            take,
            skip,
        })
    ).similarNamePartners;
}

// The server has one search over the name and the ERP id, so the name condition is that search.
export async function fetchReportingGaps(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<ReportingHierarchyGapsPageQuery['reportingHierarchyGaps']> {
    const name = filter.name as { contains?: string } | undefined;
    return (
        await adminApi(ReportingHierarchyGapsPageDocument, {
            search: name?.contains ?? null,
            take,
            skip,
        })
    ).reportingHierarchyGaps;
}

// A count is a page of zero rows; a tab whose count failed shows no number.
export async function fetchDefectCount(tab: DefectTab): Promise<number | null> {
    try {
        if (tab === 'unmanaged') return (await fetchUnmanagedPartners({}, 0, 0)).totalItems;
        if (tab === 'portal-users')
            return (await fetchPortalUsersWithoutPartner({}, 0, 0)).totalItems;
        if (tab === 'similar') return (await fetchSimilarNamePartners({}, 0, 0)).totalItems;
        if (tab === 'not-ready')
            return (
                await fetchNotReadyCounterparties(
                    { filter: {}, reason: null, hadOrders: null },
                    0,
                    0,
                )
            ).totalItems;
        if (tab === 'hierarchy') return (await fetchReportingGaps({}, 0, 0)).totalItems;
        if (tab === 'credit-terms') return (await fetchCreditTermGaps({}, 0, 0)).totalItems;
        if (tab === 'contracts') return await fetchContractDefectCount();
        if (tab === 'branchless') return (await fetchBranchlessCounterparties({}, 0, 0)).totalItems;
        if (tab === 'sites') return (await fetchSiteDefects({}, 0, 0)).totalItems;
        return (await fetchTaxIdDefects({}, 0, 0)).totalItems;
    } catch (e) {
        console.warn('[partners] could not count the defects:', tab, e);
        return null;
    }
}
