import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { SliceSetFacts } from './slice-set-body';

type FactsRow = Omit<SliceSetFacts, 'initiatorErpId'> & { initiatorErpId: string | null };

const FACTS_SQL = `SELECT r.id AS "approvalRequestId", r.number AS "requestNumber", r.revision,
        s.uuid AS "setUuid", s.code AS "setCode", s.name AS "setName", s.dimension,
        (SELECT count(*)::int FROM sales_slice_set_member m WHERE m."setId" = s.id
          AND m."validFrom" <= current_date AND (m."validTo" IS NULL OR m."validTo" >= current_date)) AS "activeMemberCount",
        (SELECT count(*)::int FROM sales_slice_set_rule u WHERE u."setId" = s.id
          AND u."validFrom" <= current_date AND (u."validTo" IS NULL OR u."validTo" > current_date)) AS "activeRuleCount",
        a."customFieldsErpid" AS "initiatorErpId"
    FROM sales_slice_set_approval r
    JOIN sales_slice_set s ON s.id = r."setId"
    LEFT JOIN administrator a ON a.id::text = r."initiatorAdministratorId"
    WHERE r.id = $1`;

// Reads the slice set tables of the sales-planning plugin directly, like the plan cancellation facts.
@Injectable()
export class SliceSetFactsService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Null when the initiator has no ERP user id.
    async load(ctx: RequestContext, approvalRequestId: number): Promise<SliceSetFacts | null> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [
            approvalRequestId,
        ]);
        if (!row?.initiatorErpId) return null;
        return { ...row, initiatorErpId: row.initiatorErpId };
    }
}
