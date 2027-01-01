export const SCAN_KIND = 'scan';
export const AMENDMENT_KIND = 'amendment';
export const SUPPLEMENTARY_AGREEMENT_KIND = 'supplementary-agreement';
export const CONTRACT_FILE_KINDS = [
    SCAN_KIND,
    'power-of-attorney-scan',
    'other',
    AMENDMENT_KIND,
    SUPPLEMENTARY_AGREEMENT_KIND,
] as const;
export type ContractFileKind = (typeof CONTRACT_FILE_KINDS)[number];

export const CONTRACT_HAS_SCAN_SQL = (contractExpr: string): string =>
    `EXISTS (SELECT 1 FROM contract_file f WHERE f."contractId" = ${contractExpr} AND f.kind = '${SCAN_KIND}')`;

// A scan is required only for an active customer contract; other file kinds do not count.
export const UNSCANNED_ACTIVE_CONTRACT_SQL = `EXISTS (SELECT 1 FROM contract k
    WHERE k."counterpartyId" = CAST(c.id AS text) AND k."isActive" AND k."isCustomerContract" IS TRUE
    AND NOT ${CONTRACT_HAS_SCAN_SQL('k.id')})`;

// A verified signed copy is a scan a staff member confirmed; origin and QR never count, only the confirmation does.
export const VERIFIED_SIGNED_COPY_SQL = (contractExpr: string): string =>
    `EXISTS (SELECT 1 FROM contract_file vf WHERE vf."contractId" = ${contractExpr}
       AND vf.kind = '${SCAN_KIND}' AND vf."confirmedAt" IS NOT NULL)`;
