import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { AdminApiError, adminApi } from './client';
import {
    PartnerLifecycleReasonsDocument,
    PartnerLifecycleStatesDocument,
    PartnerLifecycleTransitionsDocument,
    RecordPartnerLifecycleDocument,
    type PartnerLifecycleStatesQuery,
    type PartnerLifecycleTransitionsQuery,
    type PartnerLifecycleRecordInput,
} from './generated/graphql';

export type PartnerLifecycleState = PartnerLifecycleStatesQuery['partnerLifecycleStates'][number];
export type PartnerLifecycleTransition =
    PartnerLifecycleTransitionsQuery['partnerLifecycleTransitions']['items'][number];
export type PartnerLifecycleRecord = PartnerLifecycleTransition['records'][number];

// The server's vocabulary, in the order of a relationship's life; a filter offers exactly these.
export const LIFECYCLE_STATES = [
    'new',
    'active',
    'declining',
    'fading',
    'lost',
    'recovered',
] as const;

const VARIANTS: Record<(typeof LIFECYCLE_STATES)[number], StatusBadgeVariant> = {
    new: 'info',
    active: 'success',
    declining: 'warning',
    fading: 'orange',
    lost: 'danger',
    recovered: 'cat-1',
};

export const lifecycleVariant = (state: string): StatusBadgeVariant =>
    VARIANTS[state as keyof typeof VARIANTS] ?? 'neutral';

export const lifecycleStateKey = (state: string): string =>
    `partners.lifecycle.states.${LIFECYCLE_STATES.includes(state as never) ? state : 'unknown'}`;

export const lifecycleReasonKey = (code: string): string => `partners.lifecycle.reasons.${code}`;

const SERVER_MAX_IDS = 200;

export async function fetchLifecycleStates(
    partnerIds: readonly string[],
): Promise<Map<string, PartnerLifecycleState>> {
    const chunks: string[][] = [];
    for (let from = 0; from < partnerIds.length; from += SERVER_MAX_IDS)
        chunks.push(partnerIds.slice(from, from + SERVER_MAX_IDS));
    const pages = await Promise.all(
        chunks.map(
            async ids =>
                (await adminApi(PartnerLifecycleStatesDocument, { partnerIds: ids }))
                    .partnerLifecycleStates,
        ),
    );
    return new Map(pages.flat().map(row => [String(row.partnerId), row]));
}

export async function fetchLifecycleTransitions(
    partnerId: string,
    take: number,
): Promise<PartnerLifecycleTransitionsQuery['partnerLifecycleTransitions']> {
    return (await adminApi(PartnerLifecycleTransitionsDocument, { partnerId, take, skip: 0 }))
        .partnerLifecycleTransitions;
}

export async function fetchLifecycleReasons(): Promise<string[]> {
    return (await adminApi(PartnerLifecycleReasonsDocument)).partnerLifecycleReasons.map(
        r => r.code,
    );
}

export async function recordLifecycle(input: PartnerLifecycleRecordInput): Promise<void> {
    await adminApi(RecordPartnerLifecycleDocument, { input });
}

const ERRORS: Record<string, string> = {
    PARTNER_LIFECYCLE_REASON_UNKNOWN: 'partners.lifecycle.errors.reasonUnknown',
    PARTNER_LIFECYCLE_FOLLOW_UP_PAST: 'partners.lifecycle.errors.followUpPast',
    PARTNER_LIFECYCLE_TEXT_TOO_LONG: 'partners.lifecycle.errors.textTooLong',
    FORBIDDEN: 'partners.errors.forbidden',
};

export function lifecycleErrorKey(error: unknown): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && ERRORS[code]) || 'partners.lifecycle.errors.saveFailed';
}
