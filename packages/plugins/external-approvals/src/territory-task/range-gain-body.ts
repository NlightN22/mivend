import { createHash } from 'crypto';
import type { RangeGainFeedItem } from '@mivend/plugin-territories';

import { httpsLink } from '../request-links';

export const RANGE_GAIN_TASK_KIND = 'territory.range-gain';
const MAX_ITEMS = 500;
const MAX_SAMPLES = 10;

export interface RangeGainTaskItem {
    territoryId: string;
    territoryName: string;
    productCount: number;
    sampleProducts: string[];
}

export interface RangeGainTaskBody {
    source: string;
    kind: typeof RANGE_GAIN_TASK_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    items: RangeGainTaskItem[];
    documentUrl?: string;
}

const name = (text: string, fallback: string): string => text.trim().slice(0, 200) || fallback;

// Work keys a task by business key alone, so the key must differ from the one of the unassigned list of the same person.
export const rangeGainKeyOf = (assigneeErpId: string, episode: number): string =>
    `range-gain:${assigneeErpId}:${episode}`;

export function toRangeGainItems(items: RangeGainFeedItem[]): RangeGainTaskItem[] {
    return items.slice(0, MAX_ITEMS).map(item => {
        const productCount = Math.max(0, Math.trunc(item.productCount));
        return {
            territoryId: item.territoryUuid,
            territoryName: name(item.territoryName, item.territoryUuid),
            productCount,
            sampleProducts: item.sampleProducts
                .map(sample => sample.trim().slice(0, 200))
                .filter(sample => sample !== '')
                .slice(0, Math.min(MAX_SAMPLES, productCount)),
        };
    });
}

export const rangeGainHash = (items: RangeGainTaskItem[]): string =>
    createHash('sha256').update(JSON.stringify(items)).digest('hex');

export function buildRangeGainBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    assigneeErpId: string;
    episode: number;
    revision: number;
    items: RangeGainTaskItem[];
}): RangeGainTaskBody {
    const documentUrl = httpsLink(input.managerPublicUrl, '/territory-product-coverage');
    return {
        source: input.sourceId,
        kind: RANGE_GAIN_TASK_KIND,
        businessKey: rangeGainKeyOf(input.assigneeErpId, input.episode),
        revision: input.revision,
        assignee: { system: 'erp', id: input.assigneeErpId },
        items: input.items,
        ...(documentUrl && { documentUrl }),
    };
}
