import {
    CONTRACT_HAS_SCAN_SQL,
    MANUFACTURER_REQUIRED_CONTRACT_TYPES,
    VERIFIED_SIGNED_COPY_SQL,
} from '@mivend/plugin-counterparty';

export const DEFECT_TODAY_PARAM = 'defectToday';
export const DEFECT_MANUFACTURER_TYPES_PARAM = 'defectManufacturerTypes';

export interface ContractDefectRule {
    code: string;
    labelKey: string;
    // Fixed SQL over "contract" aliased "k"; every rule only sees live contracts (active, not finished).
    predicate: string;
}

const CUSTOMER = `"k"."isCustomerContract" IS TRUE`;

export const CONTRACT_DEFECT_RULES: readonly ContractDefectRule[] = [
    {
        code: 'no-term',
        labelKey: 'contractDefects.rule.no-term',
        predicate: `("k"."validFrom" IS NULL OR "k"."validTo" IS NULL)`,
    },
    {
        code: 'expired-still-live',
        labelKey: 'contractDefects.rule.expired-still-live',
        predicate: `"k"."validTo" < CAST(:${DEFECT_TODAY_PARAM} AS date)`,
    },
    {
        code: 'close-blocked',
        labelKey: 'contractDefects.rule.close-blocked',
        predicate: `"k"."closeBlockers" IS NOT NULL`,
    },
    {
        code: 'no-scan',
        labelKey: 'contractDefects.rule.no-scan',
        predicate: `(${CUSTOMER} AND NOT ${CONTRACT_HAS_SCAN_SQL('"k"."id"')})`,
    },
    {
        code: 'scan-unconfirmed',
        labelKey: 'contractDefects.rule.scan-unconfirmed',
        predicate: `(${CUSTOMER} AND ${CONTRACT_HAS_SCAN_SQL('"k"."id"')} AND NOT ${VERIFIED_SIGNED_COPY_SQL('"k"."id"')})`,
    },
    {
        code: 'no-organization',
        labelKey: 'contractDefects.rule.no-organization',
        predicate: `btrim(coalesce("k"."organizationId", '')) = ''`,
    },
    {
        code: 'unknown-organization',
        labelKey: 'contractDefects.rule.unknown-organization',
        predicate: `(btrim(coalesce("k"."organizationId", '')) <> '' AND NOT EXISTS (SELECT 1 FROM "organization_requisites" "o" WHERE "o"."erpId" = "k"."organizationId"))`,
    },
    {
        code: 'no-currency',
        labelKey: 'contractDefects.rule.no-currency',
        predicate: `"k"."currency" IS NULL`,
    },
    {
        code: 'brand-without-manufacturer',
        labelKey: 'contractDefects.rule.brand-without-manufacturer',
        predicate: `("k"."contractType" = ANY(:${DEFECT_MANUFACTURER_TYPES_PARAM}) AND btrim(coalesce("k"."brandManufacturerId", '')) = '')`,
    },
];

export const CONTRACT_DEFECT_CODES: readonly string[] = CONTRACT_DEFECT_RULES.map(r => r.code);

export const manufacturerTypes = (): string[] => [...MANUFACTURER_REQUIRED_CONTRACT_TYPES];
