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

const KIND_TYPE: Record<string, ActivityMechanic['type']> = {
    ladder: 'volume-threshold',
    gift: 'gift',
    bundle: 'bundle',
};

// The activity's own gift, bundle or steps are the first mechanic's; later ones of a type belong to the extra entries.
function mechanicOf<T extends ActivityMechanic['type']>(
    activity: MarketingActivity,
    type: T,
): Extract<ActivityMechanic, { type: T }> | null {
    if (KIND_TYPE[activity.kind] !== type) return null;
    return (activity.mechanics?.find(m => m.type === type) ?? null) as Extract<
        ActivityMechanic,
        { type: T }
    > | null;
}

function extraMechanic(
    activity: MarketingActivity,
    kind: string,
    taken: Map<string, number>,
): ActivityMechanic | null {
    const type = KIND_TYPE[kind];
    if (!type) return null;
    const seen = taken.get(type) ?? (KIND_TYPE[activity.kind] === type ? 1 : 0);
    taken.set(type, seen + 1);
    return activity.mechanics?.filter(m => m.type === type)[seen] ?? null;
}

export function toMarketingActivityView(
    activity: MarketingActivity,
    now: Date,
): MarketingActivityView {
    const entry = activity.registryEntry;
    const taken = new Map<string, number>();
    return {
        id: activity.id,
        uuid: activity.uuid,
        number: activity.number,
        createdAt: activity.createdAt,
        title: activity.title,
        goal: activity.goal,
        budget: activity.budget,
        targetSales: activity.targetSales,
        fundingOwnPercent: entry?.fundingOwnPercent ?? null,
        fundingSupplierPercent: entry?.fundingSupplierPercent ?? null,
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
        rebateProgram: activity.rebateProgram
            ? {
                  uuid: activity.rebateProgram.uuid,
                  number: activity.rebateProgram.number,
                  status: activity.rebateProgram.status,
                  periodFrom: activity.rebateProgram.periodFrom,
                  periodTo: activity.rebateProgram.periodTo,
              }
            : null,
        mechanicEntries: (activity.extraEntries ?? []).map(extra => {
            const own = extraMechanic(activity, extra.benefitType, taken);
            return {
                gift: own?.type === 'gift' ? own : null,
                bundle: own?.type === 'bundle' ? own : null,
                registryEntryId: extra.id,
                number: extra.number,
                status: extra.status,
                kind: extra.benefitType,
                percent: extra.percent ?? 0,
                fixedPrice: extra.benefitType === 'fixed-price' ? extra.fixedPrice : null,
                fixedPriceProductIds: extra.benefitType === 'fixed-price' ? extra.productIds : null,
                facetCode: extra.facetCode,
                productGroup: extra.facetValueCode,
            };
        }),
    };
}
