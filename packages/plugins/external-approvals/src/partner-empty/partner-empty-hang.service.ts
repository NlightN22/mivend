import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery, partnerOwnerSql } from 'shared';

import type { EmptyReason } from './partner-empty-body';
import type { HangFacts } from './partner-empty-rules';

export interface PartnerRow {
    id: number;
    uuid: string;
    number: string;
    name: string;
    status: string;
    retired: boolean;
    openLinks: number;
    managerErpId: string | null;
    reason: EmptyReason;
}

const PARTNER_SQL = `SELECT p.id, p.uuid::text AS uuid, p.number, p.name, p.status,
        p."retiredIntoPartnerId" IS NOT NULL AS retired,
        (SELECT count(*)::int FROM partner_counterparty l WHERE l."partnerId" = p.id AND l."validTo" IS NULL) AS "openLinks",
        owner."customFieldsErpid" AS "managerErpId",
        CASE WHEN EXISTS (SELECT 1 FROM partner_counterparty l WHERE l."partnerId" = p.id)
              AND NOT EXISTS (SELECT 1 FROM partner_counterparty l JOIN counterparty c ON c.id = l."counterpartyId"
                               WHERE l."partnerId" = p.id AND c."isActive")
             THEN 'all-counterparties-inactive' ELSE 'no-links' END AS reason
    FROM partner p
    LEFT JOIN administrator owner ON owner.id::text = ${partnerOwnerSql('p."id"')} AND owner."deletedAt" IS NULL
    WHERE p.id = $1`;

const CPS = `(SELECT DISTINCT "counterpartyId"::text FROM partner_counterparty WHERE "partnerId" = $1)`;

const FACTS_SQL = `SELECT
  COALESCE((SELECT (array_agg(DISTINCT a.number))[1:100] FROM rebate_agreement a
             WHERE a."partnerUuid" = $2 AND a.status <> 'ended'), '{}') AS "agreementNumbers",
  COALESCE((SELECT (array_agg(DISTINCT c.number))[1:100] FROM partner_commitment c
             WHERE c."partnerId" = $1 AND c.status = 'effective' AND c."validTo" >= CURRENT_DATE), '{}') AS "commitmentNumbers",
  COALESCE((SELECT (array_agg(DISTINCT pr.number))[1:100] FROM rebate_program_participation pp
             JOIN rebate_program pr ON pr.uuid = pp."programUuid" AND pr.version = pp."programVersion"
             WHERE pp."partnerUuid" = $2 AND pp.status = 'joined' AND pr.status <> 'ended'), '{}') AS "programParticipations",
  COALESCE((SELECT json_agg(json_build_object('currency', t.currency, 'amount', t.amount)) FROM (
             SELECT b.currency, sum(b."closingBalance")::bigint AS amount FROM settlement_balance b
              WHERE b."counterpartyId" IN ${CPS} AND NOT b."isDeleted"
              GROUP BY b.currency HAVING sum(b."closingBalance") <> 0 LIMIT 100) t), '[]'::json) AS "openBalances",
  (SELECT count(*)::int FROM rebate_settlement s JOIN rebate_agreement a ON a.uuid = s."agreementUuid"
    WHERE a."partnerUuid" = $2 AND NOT (s.status = 'confirmed' AND s."erpTransferStatus" = 'posted')) AS "openSettlements",
  (SELECT count(*)::int FROM (
      SELECT o.id FROM "order" o JOIN customer cu ON cu.id = o."customerId"
       WHERE cu."customFieldsCounterpartyid"::text IN ${CPS}
         AND o."orderPlacedAt" IS NOT NULL AND o.state NOT IN ('Shipped', 'Delivered', 'Cancelled')
      UNION
      SELECT o.id FROM "order" o
       WHERE o."customFieldsCounterpartyid"::text IN ${CPS}
         AND o."orderPlacedAt" IS NOT NULL AND o.state NOT IN ('Shipped', 'Delivered', 'Cancelled')) x) AS "openOrders",
  (SELECT count(*)::int FROM proforma_invoice i
    WHERE i."counterpartyId"::text IN ${CPS} AND i.status IN ('pending', 'issued')) AS "unpaidProformas",
  (SELECT count(*)::int FROM customer cu
    WHERE cu."deletedAt" IS NULL AND cu."customFieldsCounterpartyid"::text IN ${CPS}) AS "portalUsers",
  (SELECT count(*)::int FROM partner_territory_member m
    WHERE m."partnerId" = $1 AND m."validTo" IS NULL) AS "territoryAssignments"`;

// Plain reads of other plugins' tables, like the follow-up facts: this plugin owns no entity of them.
@Injectable()
export class PartnerEmptyHangService {
    constructor(private readonly connection: TransactionalConnection) {}

    async partner(ctx: RequestContext, partnerId: number): Promise<PartnerRow | null> {
        const [row] = await ctxQuery<PartnerRow[]>(this.connection, ctx, PARTNER_SQL, [partnerId]);
        return row ?? null;
    }

    async facts(ctx: RequestContext, partner: PartnerRow): Promise<HangFacts> {
        const [row] = await ctxQuery<
            Array<
                Omit<HangFacts, 'openBalances'> & {
                    openBalances: Array<{ currency: string; amount: string }>;
                }
            >
        >(this.connection, ctx, FACTS_SQL, [partner.id, partner.uuid]);
        return {
            ...row,
            openBalances: row.openBalances.map(b => ({
                currency: b.currency,
                amount: Number(b.amount),
            })),
        };
    }
}
