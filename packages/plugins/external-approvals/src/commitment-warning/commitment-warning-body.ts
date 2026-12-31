import { contractUrlFor } from '../request-links';

export const COMMITMENT_WARNING_KIND = 'commitment.warning';
export const SHORTFALL_UPDATE_STEP = 1;

export const commitmentWarningLockKey = (commitmentUuid: string): string =>
    `commitment-warning:${commitmentUuid}`;

// The key Work requires: the lower-case commitment uuid and the period end.
export const commitmentWarningKey = (commitmentUuid: string, periodEnd: string): string =>
    `${commitmentUuid.toLowerCase()}:${periodEnd}`;

export const warningIdempotencyKey = (businessKey: string, revision: number): string =>
    `${businessKey}:r${revision}`;

export interface CommitmentWarningFacts {
    commitmentUuid: string;
    commitmentNumber: string;
    kind: string;
    scope: string;
    target: string;
    contractId: number;
    partnerName: string | null;
    counterpartyName: string | null;
    ownerErpId: string | null;
    periodStart: string;
    periodEnd: string;
    forecastRatio: string | null;
}

export interface CommitmentWarningBody {
    source: string;
    kind: typeof COMMITMENT_WARNING_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    documentUrl: string;
    closed?: true;
    commitmentWarning?: {
        partnerName: string;
        counterpartyName?: string;
        commitmentText: string;
        projectedShortfallPercent: number;
        periodEnd: string;
        commitmentId: string;
    };
}

const clip = (text: string, max: number): string => text.trim().slice(0, max);

export function shortfallPercent(forecastRatio: string | null): number | null {
    if (forecastRatio === null) return null;
    const percent = Math.round((1 - Number(forecastRatio)) * 1000) / 10;
    return Math.min(100, Math.max(0, percent));
}

function unitOf(kind: string): string {
    if (kind === 'weight') return 'kg';
    return kind === 'volume' ? 'pcs' : 'currency units';
}

const scopeText = (scope: string): string =>
    scope === 'brand' ? ' of one brand' : scope === 'category' ? ' of one product category' : '';

export function commitmentText(facts: CommitmentWarningFacts): string {
    const target = Math.max(0, Number(facts.target));
    return clip(
        `Commitment ${facts.commitmentNumber}: buy at least ${target} ${unitOf(facts.kind)}${scopeText(facts.scope)} from ${facts.periodStart} to ${facts.periodEnd}`,
        2000,
    );
}

// Null when a required part cannot be filled truthfully: the caller logs it and files nothing.
export function buildCommitmentWarningBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    revision: number;
    facts: CommitmentWarningFacts;
}): CommitmentWarningBody | null {
    const { facts } = input;
    const documentUrl = contractUrlFor(input.managerPublicUrl, facts.contractId);
    const percent = shortfallPercent(facts.forecastRatio);
    const partnerName = clip(facts.partnerName ?? facts.counterpartyName ?? '', 200);
    if (!documentUrl || !facts.ownerErpId || percent === null || !partnerName) return null;
    const counterpartyName = clip(facts.counterpartyName ?? '', 200);
    return {
        source: input.sourceId,
        kind: COMMITMENT_WARNING_KIND,
        businessKey: commitmentWarningKey(facts.commitmentUuid, facts.periodEnd),
        revision: input.revision,
        assignee: { system: 'erp', id: facts.ownerErpId },
        documentUrl,
        commitmentWarning: {
            partnerName,
            ...(counterpartyName && { counterpartyName }),
            commitmentText: commitmentText(facts),
            projectedShortfallPercent: percent,
            periodEnd: facts.periodEnd,
            commitmentId: facts.commitmentUuid,
        },
    };
}

export function buildCommitmentWarningCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
    documentUrl: string;
}): CommitmentWarningBody {
    return {
        source: input.sourceId,
        kind: COMMITMENT_WARNING_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        documentUrl: input.documentUrl,
        closed: true,
    };
}
