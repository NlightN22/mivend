import { createHash } from 'crypto';
import { Logger } from '@nestjs/common';
import type { UnassignedFeedItem } from '@mivend/plugin-territories';

import { loggerCtx } from '../types';

export const TERRITORY_TASK_KIND = 'territory.unassigned';
export const MAX_TASK_ITEMS = 500;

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

const clip = (text: string): string => text.slice(0, 200);

export interface TaskSubject {
    kind: 'assignee' | 'department';
    id: string;
}

export const businessKeyOf = (subjectId: string, episode: number): string =>
    `${subjectId}:${episode}`;

export const idempotencyKeyOf = (businessKey: string, revision: number): string =>
    createHash('sha256').update(`${businessKey}\n${revision}`).digest('hex');

export function toTaskItems(items: UnassignedFeedItem[]): TerritoryTaskItem[] {
    return items.slice(0, MAX_TASK_ITEMS).map(item => ({
        counterpartyId: item.counterpartyErpId,
        counterpartyName: clip(item.counterpartyName),
        channelId: item.channelUuid,
        channelName: clip(item.channelName),
        daysWithoutTerritory: Math.max(0, item.daysWithout),
    }));
}

export const contentHash = (items: TerritoryTaskItem[]): string =>
    createHash('sha256').update(JSON.stringify(items)).digest('hex');

function documentUrlFor(base: string | undefined): string | undefined {
    if (!base) return undefined;
    const url = URL.canParse(base) ? new URL('/territory-coverage', base) : null;
    if (url?.protocol !== 'https:') {
        Logger.warn('MANAGER_PUBLIC_URL is not an https URL: documentUrl is omitted', loggerCtx);
        return undefined;
    }
    return url.toString();
}

export function buildTerritoryTaskBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    subject: TaskSubject;
    departmentName: string | null;
    episode: number;
    revision: number;
    items: TerritoryTaskItem[];
}): TerritoryTaskBody {
    const documentUrl = documentUrlFor(input.managerPublicUrl);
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
                      name: clip(input.departmentName ?? input.subject.id),
                  },
              }),
        items: input.items,
        ...(documentUrl && { documentUrl }),
    };
}
