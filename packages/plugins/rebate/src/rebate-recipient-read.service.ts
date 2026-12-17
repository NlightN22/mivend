import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, CtxLoader } from 'shared';

export type RecipientOwner = 'agreement' | 'participation' | 'settlement';

export interface RebateRecipientView {
    counterpartyId: number;
    erpId: string;
    name: string;
    linked: boolean;
}

const UUIDS = `uuid = ANY($1::uuid[])`;

const OWNERS: Record<RecipientOwner, string> = {
    agreement: `SELECT uuid, "partnerUuid", "recipientCounterpartyId" AS id FROM rebate_agreement WHERE ${UUIDS}`,
    participation: `SELECT uuid, "partnerUuid", "recipientCounterpartyId" AS id FROM rebate_program_participation WHERE ${UUIDS}`,
    settlement: `SELECT s.uuid, COALESCE(a."partnerUuid", x."partnerUuid") AS "partnerUuid",
                        COALESCE(a."recipientCounterpartyId", x."recipientCounterpartyId") AS id
                   FROM rebate_settlement s
                   LEFT JOIN rebate_agreement a ON s."programUuid" IS NULL AND a.uuid = s."agreementUuid"
                   LEFT JOIN rebate_program_participation x ON s."programUuid" IS NOT NULL AND x.uuid = s."agreementUuid"
                  WHERE s.uuid = ANY($1::uuid[])`,
};

// One query per owner kind for all the rows of a request.
@Injectable()
export class RebateRecipientReadService {
    private readonly loaders: Record<RecipientOwner, CtxLoader<RebateRecipientView | null>>;

    constructor(private readonly connection: TransactionalConnection) {
        const loader = (owner: RecipientOwner): CtxLoader<RebateRecipientView | null> =>
            new CtxLoader((ctx, uuids) => this.batch(ctx, owner, uuids));
        this.loaders = {
            agreement: loader('agreement'),
            participation: loader('participation'),
            settlement: loader('settlement'),
        };
    }

    of(
        ctx: RequestContext,
        owner: RecipientOwner,
        uuid: string,
    ): Promise<RebateRecipientView | null> {
        return this.loaders[owner].load(ctx, uuid);
    }

    private async batch(
        ctx: RequestContext,
        owner: RecipientOwner,
        uuids: readonly string[],
    ): Promise<Array<RebateRecipientView | null>> {
        const rows = await ctxQuery<Array<RebateRecipientView & { uuid: string }>>(
            this.connection,
            ctx,
            `SELECT o.uuid, c.id AS "counterpartyId", c."erpId", c."shortName" AS name,
                    EXISTS (SELECT 1 FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
                             WHERE p.uuid = o."partnerUuid" AND pc."counterpartyId" = c.id AND pc."validFrom" <= current_date
                               AND (pc."validTo" IS NULL OR pc."validTo" > current_date)) AS linked
               FROM (${OWNERS[owner]}) o JOIN counterparty c ON c.id = o.id LIMIT $2`,
            [uuids, uuids.length],
        );
        const found = new Map(rows.map(({ uuid, ...view }) => [uuid, view]));
        return uuids.map(uuid => found.get(uuid) ?? null);
    }
}
