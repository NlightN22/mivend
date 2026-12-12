import { fetchSites } from './siteRegistry';

export interface PartnerSiteCounts {
    total: number;
    confirmed: number;
    needCheck: number;
    unconfirmed: number;
    withCoordinates: number;
}

// Four counting reads over the site registry filter; no site rows travel.
export async function fetchPartnerSiteCounts(partnerId: string): Promise<PartnerSiteCounts> {
    const partner = { partnerId: { in: [partnerId] } };
    const count = async (defects?: string[]): Promise<number> =>
        (
            await fetchSites({
                take: 0,
                filter: defects ? { ...partner, defects: { in: defects } } : partner,
            })
        ).totalItems;
    const [total, unconfirmed, needCheck, noLocation] = await Promise.all([
        count(),
        count(['UNCONFIRMED']),
        count(['NO_ADDRESS', 'NO_LOCATION']),
        count(['NO_LOCATION']),
    ]);
    return {
        total,
        unconfirmed,
        needCheck,
        confirmed: Math.max(total - unconfirmed, 0),
        withCoordinates: Math.max(total - noLocation, 0),
    };
}
