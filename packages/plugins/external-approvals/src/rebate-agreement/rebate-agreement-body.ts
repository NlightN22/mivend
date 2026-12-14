import type { UserRef } from '../types';

export const REBATE_AGREEMENT_APPROVAL_TYPE = 'rebate.agreement';

import type { NamedGoods } from './rebate-goods-names';

const MS_PER_DAY = 86_400_000;
const MAX_SCOPE_SIZE = 1_000_000;
const MAX_GOODS_IDS = 500;

export type CommitmentTarget =
    | { value: number; currency: string }
    | { value: number; unit: string };

export interface RebateAgreementFacts {
    agreementUuid: string;
    number: string;
    version: number;
    currency: string;
    partnerUuid: string;
    partnerName: string;
    templateKey: string;
    templateName: string;
    templateVersion: number;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    scale: Array<{ threshold: number; ratePercent: number }>;
    limitAmount: number | null;
    goalAmount: number | null;
    goalCommitmentUuid: string | null;
    scopeSize: number;
    // Brands and categories the goods conditions include, ERP ids.
    brandIds: string[];
    categoryIds: string[];
    goods: NamedGoods | null;
    // `all` marks the block that stands for every counterparty of the partner (no counted rules).
    counterpartyScope: { id: string; version: number; count: number; all?: boolean } | null;
    recipientName: string;
    commitmentTarget: CommitmentTarget | null;
    initiatorErpId: string;
}

export interface RebateAgreementBody {
    source: string;
    approvalType: typeof REBATE_AGREEMENT_APPROVAL_TYPE;
    documentId: string;
    documentNumber: string;
    documentVersion: number;
    initiator: UserRef;
    currency: string;
    rebateAgreement: {
        partner: { id: string; name: string };
        template: { key: string; name: string; version: number };
        period: { from: string; to: string };
        settlementInterval: string;
        metric: string;
        scale: Array<{ threshold: number; ratePercent: number }>;
        limitAmount: number | null;
        goalAmount: number | null;
        goalCommitmentId: string | null;
        scopeSize: number;
        productConditions?: NamedGoods;
        counterpartyScope?: { id: string; version: number; name: string; count: number };
        goalCommitmentTarget?: CommitmentTarget;
        facts: {
            concessionEstimate: number | null;
            maxRatePercent: number;
            periodDays: number;
            brandIds: string[];
            categoryIds: string[];
        };
    };
}

export const periodDays = (from: string, to: string): number =>
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1;

// The cost of the concession is capped by the limit of the rebate; unknown is null, never zero.
export function concessionEstimate(
    maxRatePercent: number,
    goalAmount: number | null,
    limitAmount: number | null,
): number | null {
    const atGoal = goalAmount === null ? null : Math.round((goalAmount * maxRatePercent) / 100);
    if (atGoal === null) return limitAmount;
    return limitAmount === null ? atGoal : Math.min(limitAmount, atGoal);
}

// The contract has no recipient field yet, so the approver reads it here; it goes first to survive the cut.
function scopeWords(facts: RebateAgreementFacts): string {
    const counted = facts.counterpartyScope?.all
        ? 'Все контрагенты партнёра'
        : `Контрагенты соглашения № ${facts.number}`;
    return `Получатель бонуса: ${facts.recipientName}. ${counted}`.slice(0, 200);
}

// Routing is decided by the approvals service; nothing here predicts approvers.
export function buildRebateAgreementBody(
    facts: RebateAgreementFacts,
    options: { sourceId: string },
): RebateAgreementBody {
    const maxRatePercent = Math.max(...facts.scale.map(step => step.ratePercent));
    return {
        source: options.sourceId,
        approvalType: REBATE_AGREEMENT_APPROVAL_TYPE,
        documentId: facts.agreementUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        rebateAgreement: {
            partner: {
                id: facts.partnerUuid,
                name: facts.partnerName.slice(0, 200) || 'Партнёр без названия',
            },
            template: {
                key: facts.templateKey.slice(0, 128),
                name: facts.templateName.slice(0, 200),
                version: facts.templateVersion,
            },
            period: { from: facts.periodFrom, to: facts.periodTo },
            settlementInterval: facts.settlementInterval,
            metric: facts.metric,
            scale: facts.scale.map(step => ({
                threshold: step.threshold,
                ratePercent: step.ratePercent,
            })),
            limitAmount: facts.limitAmount,
            goalAmount: facts.goalAmount,
            goalCommitmentId: facts.goalCommitmentUuid,
            scopeSize: Math.min(MAX_SCOPE_SIZE, Math.max(0, facts.scopeSize)),
            ...(facts.goods && { productConditions: facts.goods }),
            ...(facts.counterpartyScope && {
                counterpartyScope: {
                    id: facts.counterpartyScope.id,
                    version: facts.counterpartyScope.version,
                    count: facts.counterpartyScope.count,
                    name: scopeWords(facts),
                },
            }),
            ...(facts.goalCommitmentUuid &&
                facts.commitmentTarget && { goalCommitmentTarget: facts.commitmentTarget }),
            facts: {
                concessionEstimate: concessionEstimate(
                    maxRatePercent,
                    facts.goalAmount,
                    facts.limitAmount,
                ),
                maxRatePercent,
                periodDays: periodDays(facts.periodFrom, facts.periodTo),
                brandIds: facts.brandIds.slice(0, MAX_GOODS_IDS),
                categoryIds: facts.categoryIds.slice(0, MAX_GOODS_IDS),
            },
        },
    };
}
