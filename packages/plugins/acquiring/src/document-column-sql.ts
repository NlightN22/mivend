import type { FieldSpec } from 'shared';

const SELECT_OPERATORS = ['eq', 'notEq', 'in', 'notIn'] as const;

// Organization, trading point and branch of a proforma invoice, as fixed SQL over its aliases.
export function documentColumnFields(
    proformaAlias: string,
    counterpartyAlias: string,
): Record<string, FieldSpec> {
    const orderId = `${proformaAlias}."orderId"`;
    return {
        organizationId: { kind: 'id', sql: `${proformaAlias}."organizationId"` },
        organizationErpId: {
            kind: 'string',
            sql: `(SELECT r."erpId" FROM "organization_requisites" r WHERE r."id" = ${proformaAlias}."organizationId")`,
        },
        organization: {
            kind: 'string',
            sql: `(SELECT r."legalName" FROM "organization_requisites" r WHERE r."id" = ${proformaAlias}."organizationId")`,
        },
        tradingPointId: {
            kind: 'string',
            sql: `(SELECT o."customFieldsTradingpointid" FROM "order" o WHERE o."id" = ${orderId})`,
            operators: SELECT_OPERATORS,
        },
        // Read-time branch as in the visibility scope: the order's trading point, else the customer's.
        branchId: {
            kind: 'string',
            sql: `COALESCE((SELECT tp."servicingBranchId" FROM "order" o JOIN "trading_point" tp ON tp."id"::text = o."customFieldsTradingpointid" WHERE o."id" = ${orderId}), ${counterpartyAlias}."branchId")`,
            operators: SELECT_OPERATORS,
        },
    };
}
