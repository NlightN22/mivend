import { createHash } from 'crypto';
import type { UnassignedFeedItem } from '@mivend/plugin-territories';

import { httpsLink } from '../request-links';

export const TERRITORY_TASK_KIND = 'territory.unassigned';
export const MAX_TASK_ITEMS = 500;

// Field names are the pinned contract's; they carry a partner (see toTaskItems).
export interface TerritoryTaskItem {
    counterpartyId: string;
    counterpartyName: string;
    channelId: string;
    channelName: string;
    daysWithoutTerritory: number;
}

export interface TerritoryTaskBody {
    source: string;
    kind: typeof TERRITORY_TASK_KIND;
    businessKey: string;
    revision: number;
    assignee?: { system: 'erp'; id: string };
    department?: { id: string; name: string };
    items: TerritoryTaskItem[];
    documentUrl?: string;
}

const clip = (text: string, fallback: string): string =>
    text.trim().slice(0, 200) || fallback.slice(0, 200);

export interface TaskSubject {
    kind: 'assignee' | 'department';
    id: string;
}

export const businessKeyOf = (subjectId: string, episode: number): string =>
    `${subjectId}:${episode}`;

export const idempotencyKeyOf = (businessKey: string, revision: number): string =>
    createHash('sha256').update(`${businessKey}\n${revision}`).digest('hex');

// TEMPORARY: the pinned item schema has no partner fields, so uuid goes in counterpartyId and "<name> (<number>)" in
// counterpartyName; dropped when the additive Work contract (partnerUuid, partnerNumber, partnerName, counterpartiesCount) lands.
export const partnerLabel = (name: string, number: string): string => {
    const suffix = ` (${number})`.slice(0, 100);
    return `${name.trim().slice(0, 200 - suffix.length) || number}${suffix}`.slice(0, 200);
};

export function toTaskItems(items: UnassignedFeedItem[]): TerritoryTaskItem[] {
    return items.slice(0, MAX_TASK_ITEMS).map(item => ({
        counterpartyId: item.partnerUuid,
        counterpartyName: partnerLabel(item.partnerName, item.partnerNumber),
        channelId: item.channelUuid,
        channelName: clip(item.channelName, item.channelUuid),
        daysWithoutTerritory: Math.max(0, Math.trunc(item.daysWithout)),
    }));
}

export const contentHash = (items: TerritoryTaskItem[]): string =>
    createHash('sha256').update(JSON.stringify(items)).digest('hex');

export function buildTerritoryTaskBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    subject: TaskSubject;
    departmentName: string | null;
    episode: number;
    revision: number;
    items: TerritoryTaskItem[];
}): TerritoryTaskBody {
    const documentUrl = httpsLink(input.managerPublicUrl, '/territory-coverage');
    return {
        source: input.sourceId,
        kind: TERRITORY_TASK_KIND,
        businessKey: businessKeyOf(input.subject.id, input.episode),
        revision: input.revision,
        ...(input.subject.kind === 'assignee'
            ? { assignee: { system: 'erp' as const, id: input.subject.id } }
            : {
                  department: {
                      id: input.subject.id,
                      name: clip(input.departmentName ?? '', input.subject.id),
                  },
              }),
        items: input.items,
        ...(documentUrl && { documentUrl }),
    };
}
