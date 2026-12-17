import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractCommitment, Contract } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import type { ManagerSubject } from './commitment-recipients.service';

export interface Candidate {
    commitment: ContractCommitment;
    contract: Contract;
    counterparty: ManagerSubject & { id: number; erpId: string | null; name: string | null };
}

const DAY = (column: string): string => `to_char(${column}, 'YYYY-MM-DD')`;

// Active commitments of live contracts and counterparties whose effective period contains today.
const NEXT_SQL = `SELECT cc.id AS "ccId", cc.uuid AS "ccUuid", cc.number, cc.kind, cc.scope, cc.target::text AS target,
        cc."brandManufacturerId", cc."productCategoryId", ${DAY('cc."validFrom"')} AS "ccFrom", ${DAY('cc."validTo"')} AS "ccTo",
        c.id AS "contractId", c."erpId" AS "contractErpId", c."organizationId", c.currency,
        ${DAY('c."validFrom"')} AS "cFrom", ${DAY('c."validTo"')} AS "cTo",
        p.id AS "counterpartyId", p."erpId" AS "counterpartyErpId", p."shortName" AS "counterpartyName",
        p."assignedManagerId", p."managerErpId"
   FROM contract_commitment cc
   JOIN contract c ON c.id = cc."contractId" AND c."isActive"
   JOIN counterparty p ON p.id::text = c."counterpartyId" AND p."isActive"
  WHERE cc."isActive" AND cc.id > $1
    AND COALESCE(cc."validFrom", c."validFrom") <= $2::date
    AND COALESCE(cc."validTo", c."validTo") >= $2::date
  ORDER BY cc.id LIMIT $3`;

type Row = Record<string, string | number | null>;

export async function nextCandidates(
    connection: TransactionalConnection,
    ctx: RequestContext,
    today: string,
    afterId: number,
    limit: number,
): Promise<Candidate[]> {
    const rows = await ctxQuery<Row[]>(connection, ctx, NEXT_SQL, [afterId, today, limit]);
    return rows.map(row => ({
        commitment: Object.assign(new ContractCommitment(), {
            id: row.ccId,
            uuid: row.ccUuid,
            number: row.number,
            kind: row.kind,
            scope: row.scope,
            target: row.target,
            brandManufacturerId: row.brandManufacturerId,
            productCategoryId: row.productCategoryId,
            validFrom: row.ccFrom,
            validTo: row.ccTo,
            contractId: row.contractId,
        }),
        contract: Object.assign(new Contract(), {
            id: row.contractId,
            erpId: row.contractErpId,
            organizationId: row.organizationId,
            currency: row.currency,
            validFrom: row.cFrom,
            validTo: row.cTo,
        }),
        counterparty: {
            id: Number(row.counterpartyId),
            erpId: row.counterpartyErpId as string | null,
            name: row.counterpartyName as string | null,
            assignedManagerId: row.assignedManagerId as string | null,
            managerErpId: row.managerErpId as string | null,
        },
    }));
}
