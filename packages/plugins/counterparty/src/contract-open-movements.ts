import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { ContractCloseReason } from './contract-close-rules';
import type { Contract } from './entities/contract.entity';

const BALANCE = `FROM settlement_balance b
    WHERE (b."contractId" = $1 OR b."contractErpId" = $2) AND NOT b."isDeleted"`;

// The reconciled balance wins; documents are summed only for a contract that has no balance yet.
const OPEN_SQL = `SELECT (
    EXISTS (SELECT 1 ${BALANCE} AND b."closingBalance" <> 0)
    OR (NOT EXISTS (SELECT 1 ${BALANCE}) AND EXISTS (
        SELECT 1 FROM settlement_document_entry e
        JOIN settlement_document d ON d.id = e."documentId" AND NOT d."isDeleted"
        WHERE e."contractId" = $1 OR e."contractErpId" = $2
        GROUP BY e.currency HAVING sum(e."amountMinor") <> 0))
) AS debt, (
    EXISTS (SELECT 1 FROM "order" o WHERE o."customFieldsSelectedcontractid" = $2
        AND o."orderPlacedAt" IS NOT NULL AND o.state NOT IN ('Shipped', 'Delivered', 'Cancelled'))
    OR EXISTS (SELECT 1 FROM erp_sales_document s
        WHERE s."contractId" = $2 AND NOT s.posted AND NOT s."deletionMarked")
) AS documents`;

// "Open" as opposed to ContractMovementsPort's "ever moved". A null ERP id matches no ERP-keyed row.
export async function openMovements(
    connection: TransactionalConnection,
    ctx: RequestContext,
    contract: Contract,
): Promise<ContractCloseReason[]> {
    const [row] = await ctxQuery<Array<{ debt: boolean; documents: boolean }>>(
        connection,
        ctx,
        OPEN_SQL,
        [String(contract.id), contract.erpId],
    );
    const reasons: ContractCloseReason[] = [];
    if (row?.debt) reasons.push('open-debt');
    if (row?.documents) reasons.push('open-documents');
    return reasons;
}
