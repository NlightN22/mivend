import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { Contract } from './entities/contract.entity';

// Settlements, proforma invoices link the local id; orders and ERP sales documents carry the ERP id, usable once it exists.
const MOVEMENTS_SQL = `SELECT (
    EXISTS (SELECT 1 FROM settlement_document_entry WHERE "contractId" = $1)
    OR EXISTS (SELECT 1 FROM settlement_balance WHERE "contractId" = $1)
    OR EXISTS (SELECT 1 FROM proforma_invoice WHERE "contractId" = $1)
    OR ($2::text IS NOT NULL AND (
        EXISTS (SELECT 1 FROM "order" WHERE "customFieldsSelectedcontractid" = $2)
        OR EXISTS (SELECT 1 FROM erp_sales_document WHERE "contractId" = $2)))
) AS "found"`;

@Injectable()
export class ContractMovementsPort {
    constructor(private readonly connection: TransactionalConnection) {}

    async hasMovements(ctx: RequestContext, contract: Contract): Promise<boolean> {
        const rows = await ctxQuery<Array<{ found: boolean }>>(
            this.connection,
            ctx,
            MOVEMENTS_SQL,
            [String(contract.id), contract.erpId],
        );
        return rows[0]?.found === true;
    }
}
