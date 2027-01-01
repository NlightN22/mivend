import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { AdminApiError, adminApi } from './client';
import {
    LowerPartnerRiskDocument,
    PartnerBlocksDocument,
    PartnerRiskDocument,
    RaisePartnerRiskDocument,
    RemovePartnerBlockDocument,
    SetPartnerBlockDocument,
    type PartnerBlocksQuery,
    type PartnerRiskQuery,
} from './generated/graphql';

export type PartnerRisk = PartnerRiskQuery['partnerRisk'];
export type PartnerBlockList = PartnerBlocksQuery['partnerBlocks'];
export type PartnerBlockRow = PartnerBlockList['items'][number];

export const RISK_LEVELS = ['low', 'medium', 'high'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export type RiskDialogMode = 'raise' | 'lower' | 'setBlock' | 'removeBlock';

const VARIANTS: Record<RiskLevel, StatusBadgeVariant> = {
    low: 'success',
    medium: 'warning',
    high: 'danger',
};

export const riskVariant = (level: string): StatusBadgeVariant =>
    VARIANTS[level as RiskLevel] ?? 'neutral';

const known = <T extends string>(list: readonly T[], value: string, fallback: string): string =>
    list.includes(value as T) ? value : fallback;

export const riskLevelKey = (level: string): string =>
    `partners.risk.levels.${known(RISK_LEVELS, level, 'unknown')}`;

export const blockLevelKey = (level: string): string =>
    `partners.risk.blockLevels.${known(['manager', 'head', 'security'], level, 'unknown')}`;

export const riskEventKey = (kind: string): string =>
    `partners.risk.events.${known(['calculated', 'raise', 'lower', 'expiry'], kind, 'unknown')}`;

export const riskSourceKey = (source: string): string =>
    `partners.risk.sources.${known(['calculation', 'manager', 'security', 'schedule'], source, 'unknown')}`;

const ERRORS: Record<string, string> = {
    PARTNER_RISK_DURATION_OUT_OF_RANGE: 'partners.risk.errors.durationOutOfRange',
    PARTNER_RISK_DURATION_RULES_MISSING: 'partners.risk.errors.rulesMissing',
    PARTNER_RISK_NOT_A_RAISE: 'partners.risk.errors.notARaise',
    PARTNER_RISK_NOT_A_LOWERING: 'partners.risk.errors.notALowering',
    PARTNER_RISK_LOWER_SECURITY_RAISE: 'partners.risk.errors.lowerSecurityRaise',
    PARTNER_RISK_LOWER_BELOW_INPUTS: 'partners.risk.errors.lowerBelowInputs',
    PARTNER_RISK_PARTNER_UNKNOWN: 'partners.risk.errors.partnerUnknown',
    PARTNER_REASON_REQUIRED: 'partners.risk.errors.reasonRequired',
    PARTNER_BLOCK_NOT_ALLOWED: 'partners.risk.errors.blockNotAllowed',
    PARTNER_BLOCK_NOT_REMOVABLE: 'partners.risk.errors.blockNotRemovable',
    PARTNER_BLOCK_ALREADY_REMOVED: 'partners.risk.errors.blockAlreadyRemoved',
};

export function riskErrorKey(error: unknown): string {
    const code = error instanceof AdminApiError ? error.code : undefined;
    return (code && ERRORS[code]) || 'partners.risk.errors.saveFailed';
}

export async function fetchPartnerRisk(partnerId: string): Promise<PartnerRisk> {
    return (await adminApi(PartnerRiskDocument, { partnerId })).partnerRisk;
}

export async function fetchPartnerBlocks(partnerId: string): Promise<PartnerBlockList> {
    return (await adminApi(PartnerBlocksDocument, { partnerId })).partnerBlocks;
}

export async function raisePartnerRisk(input: {
    partnerId: string;
    level: RiskLevel;
    until: string | null;
    reason: string;
}): Promise<PartnerRisk> {
    return (await adminApi(RaisePartnerRiskDocument, input)).raisePartnerRisk;
}

export async function lowerPartnerRisk(input: {
    partnerId: string;
    level: RiskLevel;
    reason: string;
}): Promise<PartnerRisk> {
    return (await adminApi(LowerPartnerRiskDocument, input)).lowerPartnerRisk;
}

export async function setPartnerBlock(partnerId: string, reason: string): Promise<void> {
    await adminApi(SetPartnerBlockDocument, { partnerId, reason });
}

export async function removePartnerBlock(blockId: string, reason: string): Promise<void> {
    await adminApi(RemovePartnerBlockDocument, { blockId, reason });
}
