import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQuery } from 'shared';

import { SliceSetContentsService } from './slice-set-contents.service';
import type { SliceSetFacts } from './slice-set-body';

type FactsRow = Omit<SliceSetFacts, 'initiatorErpId' | 'members' | 'rules'> & {
    setId: number;
    initiatorErpId: string | null;
};

const FACTS_SQL = `SELECT r.id AS "approvalRequestId", r.number AS "requestNumber", r.revision,
        s.id AS "setId", s.uuid AS "setUuid", s.code AS "setCode", s.name AS "setName", s.dimension,
        a."customFieldsErpid" AS "initiatorErpId"
    FROM sales_slice_set_approval r
    JOIN sales_slice_set s ON s.id = r."setId"
    LEFT JOIN administrator a ON a.id::text = r."initiatorAdministratorId"
    WHERE r.id = $1`;

// Reads the slice set tables of the sales-planning plugin directly, like the plan cancellation facts.
@Injectable()
export class SliceSetFactsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly contents: SliceSetContentsService,
    ) {}

    // Null when the initiator has no ERP user id.
    async load(ctx: RequestContext, approvalRequestId: number): Promise<SliceSetFacts | null> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [
            approvalRequestId,
        ]);
        if (!row?.initiatorErpId) return null;
        const { setId, ...facts } = row;
        const [members, rules] = await Promise.all([
            this.contents.members(ctx, setId, row.dimension),
            this.contents.rules(ctx, setId),
        ]);
        return { ...facts, initiatorErpId: row.initiatorErpId, members, rules };
    }
}
