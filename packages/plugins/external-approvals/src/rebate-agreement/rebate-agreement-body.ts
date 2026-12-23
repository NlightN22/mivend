import { scaleAmount } from '@mivend/plugin-rebate';
import type { AssortmentTerms, GrowthTerms, ScaleMethod } from '@mivend/plugin-rebate';

import { httpsLink, linksField, partnerUrlFor, type RequestLink } from '../request-links';
import type { UserRef } from '../types';

export const REBATE_AGREEMENT_APPROVAL_TYPE = 'rebate.agreement';

import { assortmentBlock, type RebateAssortmentBlock } from './rebate-assortment-ref';
import type { NamedGoods } from './rebate-goods-names';
import { recipientBlock } from './rebate-recipient-ref';
import type { RebateRecipientRef } from './rebate-recipient-ref';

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
    partnerId: number;
    partnerName: string;
    templateKey: string;
    templateName: string;
    templateVersion: number;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
    metric: string;
    scale: Array<{ threshold: number; ratePercent: number }>;
    scaleMethod: ScaleMethod;
    limitAmount: number | null;
    goalAmount: number | null;
    goalPartnerCommitmentUuid: string | null;
    goalSnapshotAmount: number | null;
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    scopeSize: number;
    // Brands and categories the goods conditions include, ERP ids.
    brandIds: string[];
    categoryIds: string[];
    goods: NamedGoods | null;
    counterpartyScope: { id: string; version: number; count: number } | null;
    recipient: RebateRecipientRef | null;
    commitmentTarget: CommitmentTarget | null;
    belowFloorAllowed: boolean;
    fundingOwnPercent: number | null;
    fundingSupplierPercent: number | null;
    hasCommitments: boolean;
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
    documentUrl?: string;
    links?: RequestLink[];
    rebateAgreement: RebateAssortmentBlock & {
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
        growth?: RebateGrowthBlock;
        recipient?: RebateRecipientRef;
        approverFacts: {
            agreementNumber: string;
            belowFloorAllowed: boolean;
            plannedEffect: number | null;
            hasCommitments: boolean;
            fundingOwnPercent: number | null;
            fundingSupplierPercent: number | null;
        };
        facts: {
            concessionEstimate: number | null;
            maxRatePercent: number;
            periodDays: number;
            brandIds: string[];
            categoryIds: string[];
        };
    };
}

export interface RebateGrowthBlock {
    basePeriod: string;
    baseFixedAfterPeriod: true;
    minimumBase?: number;
    stepsPercent: Array<{ growthPercent: number; ratePercent: number }>;
    judgedPerInterval: true;
    zeroBasePolicy: string;
}

export const ZERO_BASE_POLICY =
    'При нулевой или неизвестной базе ретробонус за рост не начисляется';

// The base is always fixed after the interval ends, so the cost of the concession is unknown and stays null.
export function growthBlock(
    terms: GrowthTerms,
    scale: Array<{ threshold: number; ratePercent: number }>,
): RebateGrowthBlock {
    return {
        basePeriod: terms.basePeriod,
        baseFixedAfterPeriod: true,
        ...(terms.minimumBase !== null && { minimumBase: terms.minimumBase }),
        stepsPercent: scale.map(step => ({
            growthPercent: step.threshold,
            ratePercent: step.ratePercent,
        })),
        judgedPerInterval: true,
        zeroBasePolicy: ZERO_BASE_POLICY,
    };
}

export const periodDays = (from: string, to: string): number =>
    Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY) + 1;

// The cost of the concession is capped by the limit of the rebate; unknown is null, never zero.
export function concessionEstimate(
    scale: Array<{ threshold: number; ratePercent: number }>,
    method: ScaleMethod,
    goalAmount: number | null,
    limitAmount: number | null,
): number | null {
    const maxRatePercent = Math.max(...scale.map(step => step.ratePercent));
    const atGoal =
        goalAmount === null
            ? null
            : method === 'progressive'
              ? scaleAmount(scale, goalAmount, method)
              : Math.round((goalAmount * maxRatePercent) / 100);
    if (atGoal === null) return limitAmount;
    return limitAmount === null ? atGoal : Math.min(limitAmount, atGoal);
}

// Routing is decided by the approvals service; nothing here predicts approvers.
export function buildRebateAgreementBody(
    facts: RebateAgreementFacts,
    options: { sourceId: string; managerPublicUrl?: string },
): RebateAgreementBody {
    const maxRatePercent = Math.max(...facts.scale.map(step => step.ratePercent));
    const documentUrl = httpsLink(
        options.managerPublicUrl,
        `/commercial-terms/rebate-agreements/${facts.agreementUuid}`,
    );
    const growth = facts.metric === 'growth' ? facts.growth : null;
    const estimate = growth
        ? null
        : concessionEstimate(
              facts.scale,
              facts.scaleMethod,
              facts.goalAmount ?? facts.goalSnapshotAmount,
              facts.limitAmount,
          );
    return {
        source: options.sourceId,
        approvalType: REBATE_AGREEMENT_APPROVAL_TYPE,
        documentId: facts.agreementUuid,
        documentNumber: facts.number.slice(0, 100),
        documentVersion: facts.version,
        initiator: { system: 'erp', id: facts.initiatorErpId },
        currency: facts.currency,
        ...(documentUrl && { documentUrl }),
        ...linksField([['partner', partnerUrlFor(options.managerPublicUrl, facts.partnerId)]]),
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
            goalCommitmentId: facts.goalPartnerCommitmentUuid,
            scopeSize: Math.min(MAX_SCOPE_SIZE, Math.max(0, facts.scopeSize)),
            ...(facts.goods && { productConditions: facts.goods }),
            ...(facts.counterpartyScope && {
                counterpartyScope: {
                    ...facts.counterpartyScope,
                    name: `Контрагенты соглашения № ${facts.number}`.slice(0, 200),
                },
            }),
            ...(facts.goalPartnerCommitmentUuid &&
                facts.commitmentTarget && { goalCommitmentTarget: facts.commitmentTarget }),
            ...(growth && { growth: growthBlock(growth, facts.scale) }),
            ...recipientBlock(facts.recipient),
            ...assortmentBlock(facts.assortment),
            approverFacts: {
                agreementNumber: facts.number.slice(0, 64),
                belowFloorAllowed: facts.belowFloorAllowed,
                plannedEffect: estimate !== null && estimate > 0 ? estimate : null,
                hasCommitments: facts.hasCommitments,
                fundingOwnPercent: facts.fundingOwnPercent,
                fundingSupplierPercent: facts.fundingSupplierPercent,
            },
            facts: {
                concessionEstimate: estimate,
                maxRatePercent,
                periodDays: periodDays(facts.periodFrom, facts.periodTo),
                brandIds: facts.brandIds.slice(0, MAX_GOODS_IDS),
                categoryIds: facts.categoryIds.slice(0, MAX_GOODS_IDS),
            },
        },
    };
}
