import { EXPIRING_SOON_DAYS } from './discount-registry-list-query';
import { MarketingActivity } from './marketing-activity.entity';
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
        ladder: activity.mechanics?.find(m => m.type === 'volume-threshold') ?? null,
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
    };
}
