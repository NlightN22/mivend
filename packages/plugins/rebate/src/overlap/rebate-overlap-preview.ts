import type { RequestContext, TransactionalConnection } from '@vendure/core';

import type { RebateFactPort } from '../rebate-fact-source';
import { overlappingRebates, sameMetricRebates, type LiveRebate } from '../rebate-live-overlap';
import { readOverlapItem } from './rebate-overlap-documents';
import { totalPayout, type OverlapMode } from './rebate-overlap-policy';
import {
    RebateOverlapError,
    type OverlapDocumentKind,
    type OverlapItem,
} from './rebate-overlap-types';

export interface OverlapPreview {
    partnerUuid: string;
    currency: string;
    items: OverlapItem[];
    // Null: a document has no known maximum (or another currency), so the total is unknown.
    totalPayout: number | null;
    // The lowest template maximum rate of the documents: the ceiling of the total rate.
    templateMaxRatePercent: number | null;
    suggestedMode: OverlapMode;
}

// The set an overlap approval would hold: the document and every live rebate of the partner it clashes with.
export async function previewOverlap(
    connection: TransactionalConnection,
    ctx: RequestContext,
    facts: RebateFactPort,
    input: { partnerUuid: string; kind: OverlapDocumentKind; uuid: string },
): Promise<OverlapPreview> {
    const own = await readOverlapItem(connection, ctx, input.kind, input.uuid);
    if (!own) throw new RebateOverlapError('NOT_FOUND');
    const clashes: LiveRebate[] = [
        ...(input.kind === 'agreement' ? await sameMetricRebates(connection, ctx, input.uuid) : []),
        ...(await overlappingRebates(connection, ctx, facts, {
            owner: { kind: input.kind, uuid: input.uuid },
            partnerUuid: input.partnerUuid,
            periodFrom: own.periodFrom,
            periodTo: own.periodTo,
        })),
    ];
    const items = [own];
    for (const clash of clashes) {
        if (items.some(i => i.uuid === clash.uuid)) continue;
        const item = await readOverlapItem(connection, ctx, clash.kind, clash.uuid);
        if (item) items.push(item);
    }
    if (items.length < 2) throw new RebateOverlapError('NO_OVERLAP');
    const rates = items.map(i => i.maxRatePercent).filter((r): r is number => r !== null);
    const sameCurrency = items.every(i => i.currency === own.currency);
    return {
        partnerUuid: input.partnerUuid,
        currency: own.currency,
        items,
        totalPayout: sameCurrency ? totalPayout(items.map(i => i.maxAmount)) : null,
        templateMaxRatePercent: rates.length > 0 ? Math.min(...rates) : null,
        suggestedMode: 'largest-benefit',
    };
}
