import { adminApi } from './client';
import {
    LinkPartnerSiteDocument,
    PartnerSitesPageDocument,
    SiteDefectsPageDocument,
    SiteSearchDocument,
    UnlinkPartnerSiteDocument,
    type PartnerSitesPageQuery,
    type SiteFilterParameter,
    type SiteDefectsPageQuery,
} from './generated/graphql';

export type PartnerSiteItem = PartnerSitesPageQuery['partnerSites']['items'][number];
export type SiteList<T> = { items: T[]; totalItems: number };

const ADDRESS_SOURCES = ['erp', 'geocoded', 'manual', 'legal'];
const DEFECTS = ['NO_ADDRESS', 'NO_LOCATION', 'INACTIVE'];

// An unknown code from a newer server falls back to the neutral label, never to the raw code.
export function addressSourceKey(code: string): string {
    return `partners.sites.source.${ADDRESS_SOURCES.includes(code) ? code : 'unknown'}`;
}

export function defectKey(code: string): string {
    return `partners.sites.defect.${DEFECTS.includes(code) ? code : 'unknown'}`;
}

// A site held only through a counterparty has no direct link to remove.
export function originKeys(site: Pick<PartnerSiteItem, 'origin' | 'directlyLinked'>): string[] {
    const keys = site.origin === 'counterparty' ? ['partners.sites.origin.counterparty'] : [];
    return site.directlyLinked ? [...keys, 'partners.sites.origin.direct'] : keys;
}

export function hasCoordinates(site: Pick<PartnerSiteItem, 'defects'>): boolean {
    return !site.defects.includes('NO_LOCATION');
}

export function formatCoordinates(site: Pick<PartnerSiteItem, 'latitude' | 'longitude'>): string {
    if (site.latitude == null || site.longitude == null) return '';
    return `${site.latitude.toFixed(5)}, ${site.longitude.toFixed(5)}`;
}

export async function fetchPartnerSites(
    partnerId: string,
    take: number,
    skip: number,
): Promise<SiteList<PartnerSiteItem>> {
    return (await adminApi(PartnerSitesPageDocument, { partnerId, take, skip })).partnerSites;
}

export async function fetchSiteDefects(
    filter: Record<string, unknown>,
    take: number,
    skip: number,
): Promise<SiteDefectsPageQuery['siteDefects']> {
    return (
        await adminApi(SiteDefectsPageDocument, {
            filter: filter as SiteFilterParameter,
            take,
            skip,
        })
    ).siteDefects;
}

// The server leaves out the sites the partner already shows, derived or linked directly.
export async function searchSites(
    term: string,
    excludePartnerId?: string,
): Promise<PartnerSiteItem[]> {
    return (await adminApi(SiteSearchDocument, { term, excludePartnerId })).siteSearch;
}

export async function linkPartnerSite(partnerId: string, siteId: string): Promise<void> {
    await adminApi(LinkPartnerSiteDocument, { partnerId, siteId });
}

export async function unlinkPartnerSite(partnerId: string, siteId: string): Promise<void> {
    await adminApi(UnlinkPartnerSiteDocument, { partnerId, siteId });
}
