import { EXPIRING_SOON_DAYS } from './discount-registry-list-query';
import { type ActivityMechanic, MarketingActivity } from './marketing-activity.entity';
import type { MarketingActivityView } from './marketing-activity.types';

const DAY_MS = 24 * 60 * 60 * 1000;

// Mirrors REGISTRY_STATUS_SQL; the list filters by the SQL, the row shows this with one clock per page.
function viewStatus(activity: MarketingActivity, now: Date): string {
    const entry = activity.registryEntry;
    if (!entry) return 'pending';
    if (entry.status !== 'materialized') return entry.status;
    if (entry.stoppedAt) return 'stopped';
    const to = entry.validTo?.getTime() ?? 0;
    if (to < now.getTime()) return 'expired';
    return to < now.getTime() + EXPIRING_SOON_DAYS * DAY_MS ? 'expiring-soon' : 'active';
}

function mechanicOf<T extends ActivityMechanic['type']>(
    activity: MarketingActivity,
    type: T,
): Extract<ActivityMechanic, { type: T }> | null {
    return (activity.mechanics?.find(m => m.type === type) ?? null) as Extract<
        ActivityMechanic,
        { type: T }
    > | null;
}

export function toMarketingActivityView(
    activity: MarketingActivity,
    now: Date,
): MarketingActivityView {
    const entry = activity.registryEntry;
    return {
        id: activity.id,
        uuid: activity.uuid,
        number: activity.number,
        createdAt: activity.createdAt,
        title: activity.title,
        goal: activity.goal,
        budget: activity.budget,
        targetSales: activity.targetSales,
        kind: activity.kind,
        status: viewStatus(activity, now),
        applied: entry?.status === 'materialized',
        stoppedAt: entry?.stoppedAt ?? null,
        stopReason: entry?.stopReason ?? null,
        stoppedByName: entry?.stoppedByName ?? null,
        periodFrom: activity.periodFrom,
        periodTo: activity.periodTo,
        scope: activity.scope,
        percent: entry?.percent ?? 0,
        ladder: mechanicOf(activity, 'volume-threshold'),
        gift: mechanicOf(activity, 'gift'),
        bundle: mechanicOf(activity, 'bundle'),
        fixedPrice: entry?.benefitType === 'fixed-price' ? entry.fixedPrice : null,
        fixedPriceProductIds: entry?.benefitType === 'fixed-price' ? entry.productIds : null,
        facetCode: entry?.facetCode ?? null,
        productGroup: entry?.facetValueCode ?? null,
        priceTypeCode: entry?.priceTypeCode ?? '',
        counterpartyIds: entry?.counterpartyIds ?? null,
        justification: entry?.justification ?? null,
        publishedToClient: activity.publishedToClient,
        createdBy: activity.createdBy,
        registryEntryId: activity.registryEntryId,
        grantRequestNumber: entry?.number ?? '',
        template: entry?.template ?? null,
        mechanicEntries: (activity.extraEntries ?? []).map(extra => ({
            registryEntryId: extra.id,
            number: extra.number,
            status: extra.status,
            kind: extra.benefitType,
            percent: extra.percent ?? 0,
            fixedPrice: extra.benefitType === 'fixed-price' ? extra.fixedPrice : null,
            fixedPriceProductIds: extra.benefitType === 'fixed-price' ? extra.productIds : null,
            facetCode: extra.facetCode,
            productGroup: extra.facetValueCode,
        })),
    };
}
