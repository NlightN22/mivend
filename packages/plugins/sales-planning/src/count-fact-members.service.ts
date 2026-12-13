import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

import type { PartnerSet } from './count-fact-plan';
import { MAX_LINK_ROWS, PartnerLinksService } from './partner-links.service';

interface MemberRecord {
    partner: string;
    from: string;
    to: string | null;
}

// The partners a primary territory held on given days, each with the counterparties linked to it that day; nothing is cut by the viewer here.
@Injectable()
export class CountFactMembersService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly links: PartnerLinksService,
    ) {}

    // Null when the territory is gone or not primary; a product territory counts a range, which a count cannot say.
    async onDays(
        ctx: RequestContext,
        territoryId: number,
        days: readonly string[],
    ): Promise<Map<string, PartnerSet[]> | null> {
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: territoryId });
        if (!territory || territory.type !== 'primary' || days.length === 0) return null;
        const sorted = [...days].sort();
        const period = { from: sorted[0], to: sorted[sorted.length - 1] };
        const records = await ctxQueryBounded<MemberRecord>(
            this.connection,
            ctx,
            `SELECT p."uuid"::text AS "partner", m."validFrom"::text AS "from", m."validTo"::text AS "to"
             FROM "partner_territory_member" m JOIN "partner" p ON p."id" = m."partnerId"
             WHERE m."territoryId" = $1 AND m."kind" = 'primary'
               AND m."validFrom" <= $3::date AND (m."validTo" IS NULL OR m."validTo" > $2::date)`,
            [territoryId, period.from, period.to],
            MAX_LINK_ROWS,
        );
        const links = await this.links.links(
            ctx,
            [...new Set(records.map(r => r.partner))],
            period,
        );
        const byPartner = new Map<string, typeof links>();
        for (const link of links) {
            byPartner.set(link.partnerUuid, [...(byPartner.get(link.partnerUuid) ?? []), link]);
        }
        const on = (day: string, from: string, to: string | null): boolean =>
            from <= day && (to === null || to > day);
        return new Map(
            sorted.map(day => [
                day,
                [...new Set(records.filter(r => on(day, r.from, r.to)).map(r => r.partner))]
                    .sort()
                    .map(partner => ({
                        partner,
                        ids: [
                            ...new Set(
                                (byPartner.get(partner) ?? [])
                                    .filter(l => on(day, l.from, l.to))
                                    .map(l => l.erpId),
                            ),
                        ].sort(),
                    })),
            ]),
        );
    }
}
