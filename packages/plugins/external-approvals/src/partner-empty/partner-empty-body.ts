import { createHash } from 'node:crypto';

import { canonicalJson } from '../canonical-json';
import { linksField } from '../request-links';
import type { HangFacts } from './partner-empty-rules';

export const PARTNER_EMPTY_KIND = 'partner.no-counterparties';
export type EmptyReason = 'all-counterparties-inactive' | 'no-links';

const MAX_LIST = 100;
const clip = (text: string, max: number): string => text.trim().slice(0, max);

export const partnerEmptyLockKey = (partnerUuid: string): string =>
    `partner-empty-task:${partnerUuid}`;
export const dateNumber = (isoDay: string): number => Number(isoDay.replace(/-/g, ''));
export const nextEpisodeKey = (partnerUuid: string, isoDay: string): string =>
    `${partnerUuid}:${dateNumber(isoDay)}`;
export const emptyIdempotencyKey = (businessKey: string, revision: number): string =>
    createHash('sha256').update(`${businessKey}\n${revision}`).digest('hex');

export interface PartnerEmptyFacts {
    partnerUuid: string;
    partnerNumber: string;
    partnerName: string;
    reason: EmptyReason;
    managerErpId: string;
    attached: HangFacts;
}

// No assignee and no department: the task service finds the head by the responsible manager.
export function buildPartnerEmptyData(facts: PartnerEmptyFacts): Record<string, unknown> {
    const list = (items: string[], max: number): string[] | undefined =>
        items.length ? items.slice(0, MAX_LIST).map(item => clip(item, max)) : undefined;
    const balances = facts.attached.openBalances.filter(b => /^[A-Z]{3}$/.test(b.currency));
    const attached = {
        agreementNumbers: list(facts.attached.agreementNumbers, 64),
        commitmentNumbers: list(facts.attached.commitmentNumbers, 64),
        programParticipations: list(facts.attached.programParticipations, 200),
        openBalances: balances.length ? balances.slice(0, MAX_LIST) : undefined,
    };
    return {
        partner: {
            id: facts.partnerUuid,
            number: clip(facts.partnerNumber, 64),
            name: clip(facts.partnerName, 200) || clip(facts.partnerNumber, 64),
        },
        reason: facts.reason,
        responsibleManager: { system: 'erp', id: facts.managerErpId },
        attached: Object.fromEntries(Object.entries(attached).filter(([, v]) => v !== undefined)),
    };
}

export const dataHash = (data: Record<string, unknown>): string =>
    createHash('sha256').update(canonicalJson(data)).digest('hex');

export function buildPartnerEmptyBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    data: Record<string, unknown>;
    partnerUrl?: string;
}): Record<string, unknown> {
    return {
        source: input.sourceId,
        kind: PARTNER_EMPTY_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        ...linksField([['partner', input.partnerUrl]]),
        partnerNoCounterparties: input.data,
    };
}

export function buildPartnerEmptyCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
}): Record<string, unknown> {
    return {
        source: input.sourceId,
        kind: PARTNER_EMPTY_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        closed: true,
    };
}
