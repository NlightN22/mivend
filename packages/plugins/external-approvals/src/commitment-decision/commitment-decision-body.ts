import {
    contractUrlFor,
    customerUrlFor,
    httpsLink,
    linksField,
    type RequestLink,
} from '../request-links';
import { reviewIdempotencyKey } from '../plan-review/plan-review-body';

export const COMMITMENT_DECISION_KIND = 'contract.commitment-decision';
const MAX_REASON = 2000;
const clip = (text: string, max: number): string => text.trim().slice(0, max);
const decimal = (value: string | null): string => Math.max(0, Number(value ?? 0)).toFixed(2);

export const commitmentDecisionLockKey = (commitmentUuid: string): string =>
    `commitment-decision:${commitmentUuid}`;
export const decisionIdempotencyKey = reviewIdempotencyKey;

export interface CommitmentDecisionFacts {
    commitmentId: number;
    commitmentUuid: string;
    commitmentNumber: string;
    kind: string;
    target: string;
    contractId: number;
    counterpartyId: number;
    contractUuid: string;
    contractNumber: string;
    currency: string | null;
    partnerUuid: string | null;
    counterpartyName: string | null;
    ownerErpId: string | null;
    periodStart: string;
    periodEnd: string;
    ratio: string | null;
    consumed: string | null;
    planToDate: string | null;
    paceRequired: string | null;
    paceActual: string | null;
    unreachable: boolean;
    hasLeftOut?: boolean;
    decisionResolution: string | null;
    decisionReason: string | null;
}

export interface CommitmentDecisionBody {
    source: string;
    kind: typeof COMMITMENT_DECISION_KIND;
    businessKey: string;
    revision: number;
    assignee: { system: 'erp'; id: string };
    links?: RequestLink[];
    commitmentDecision?: Record<string, unknown>;
    closed?: true;
    resolution?: string;
    reason?: string;
}

function unitOf(facts: CommitmentDecisionFacts): { ru: string; en: string } | undefined {
    if (facts.kind === 'volume') return { ru: 'шт', en: 'pcs' };
    if (facts.kind === 'weight') return { ru: 'кг', en: 'kg' };
    const currency = facts.currency?.trim();
    return currency ? { ru: clip(currency, 20), en: clip(currency, 20) } : undefined;
}

// Work needs both languages on the task card; the figures are the worker's own, never recomputed here.
function texts(
    facts: CommitmentDecisionFacts,
    percent: string,
    who: string,
): Record<'title' | 'summary', { ru: string; en: string }> {
    const left = facts.hasLeftOut
        ? {
              ru: ' Часть проданных товаров не учтена в килограммах, подробности на карточке договора.',
              en: ' Some sold goods are not counted in kilograms, see the contract card.',
          }
        : { ru: '', en: '' };
    return {
        title: {
            ru: clip(`Невыполнимое обязательство ${facts.commitmentNumber}: ${who}`, 200),
            en: clip(`Unreachable commitment ${facts.commitmentNumber}: ${who}`, 200),
        },
        summary: {
            ru: clip(
                `Договор ${facts.contractNumber}, ${who}: выполнено ${percent}% плана на сегодня, нужный темп ${decimal(facts.paceRequired)} в день при фактическом ${decimal(facts.paceActual)}. Решите: обнулить лимиты, расторгнуть договор или оставить с причиной.${left.ru}`,
                2000,
            ),
            en: clip(
                `Contract ${facts.contractNumber}, ${who}: ${percent}% of the plan to date is done, the needed pace is ${decimal(facts.paceRequired)} a day against an actual ${decimal(facts.paceActual)}. Decide: zero the limits, terminate the contract or keep it with a reason.${left.en}`,
                2000,
            ),
        },
    };
}

export function buildCommitmentDecisionBody(input: {
    sourceId: string;
    managerPublicUrl?: string;
    businessKey: string;
    revision: number;
    facts: CommitmentDecisionFacts;
}): CommitmentDecisionBody | null {
    const { facts } = input;
    const decisionFormUrl = httpsLink(
        input.managerPublicUrl,
        `/contracts/${facts.contractId}/commitments/${facts.commitmentId}/decision`,
    );
    if (!decisionFormUrl || !facts.ownerErpId || !facts.partnerUuid || facts.ratio === null)
        return null;
    const who = clip(facts.counterpartyName ?? facts.contractNumber, 120);
    const percent = (Number(facts.ratio) * 100).toFixed(2);
    const unit = unitOf(facts);
    return {
        source: input.sourceId,
        kind: COMMITMENT_DECISION_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: facts.ownerErpId },
        ...linksField([
            ['contract', contractUrlFor(input.managerPublicUrl, facts.contractId)],
            ['counterparty', customerUrlFor(input.managerPublicUrl, facts.counterpartyId)],
        ]),
        commitmentDecision: {
            contractNumber: clip(facts.contractNumber, 64),
            commitmentNumber: clip(facts.commitmentNumber, 64),
            counterpartyName: clip(facts.counterpartyName ?? facts.contractNumber, 200),
            // Work requires a uuid and a counterparty has none: the partner uuid, as in territory tasks.
            counterpartyId: facts.partnerUuid,
            contractId: facts.contractUuid,
            commitmentId: facts.commitmentUuid,
            fulfilmentPercent: percent,
            planToDate: decimal(facts.planToDate),
            consumed: decimal(facts.consumed),
            target: decimal(facts.target),
            requiredPace: decimal(facts.paceRequired),
            actualPace: decimal(facts.paceActual),
            periodStart: facts.periodStart,
            periodEnd: facts.periodEnd < facts.periodStart ? facts.periodStart : facts.periodEnd,
            ...texts(facts, percent, who),
            ...(unit && { unit }),
            decisionFormUrl,
        },
    };
}

export function buildCommitmentDecisionCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    ownerErpId: string;
    resolution?: { resolution: string; reason: string | null } | null;
}): CommitmentDecisionBody {
    return {
        source: input.sourceId,
        kind: COMMITMENT_DECISION_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        assignee: { system: 'erp', id: input.ownerErpId },
        closed: true,
        ...(input.resolution && {
            resolution: input.resolution.resolution,
            ...(input.resolution.reason && { reason: clip(input.resolution.reason, MAX_REASON) }),
        }),
    };
}
