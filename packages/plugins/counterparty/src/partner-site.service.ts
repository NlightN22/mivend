import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, findBounded } from 'shared';
import { In, Not } from 'typeorm';

import { CounterpartyService } from './counterparty.service';
import { TradingPoint } from './entities/trading-point.entity';
import { PARTNER_SITE_IDS_SQL } from './partner-site-sql';

export interface PartnerSite {
    point: TradingPoint;
    counterpartyId: string;
    counterpartyName: string;
    // False for a site of another counterparty of the same partner: shown with a warning, never refused.
    own: boolean;
}

// Owner decision 2026-12-18 (#519, ADR-001): an order may pick any site of its partner.
@Injectable()
export class PartnerSiteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    // Own sites first, then the partner's other sites; another partner's are never listed.
    async findForCounterparty(
        ctx: RequestContext,
        counterpartyId: string | number,
    ): Promise<PartnerSite[]> {
        const own = String(counterpartyId);
        const ids = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT tp.id AS id FROM trading_point tp WHERE tp."counterpartyId"::text = $1::text
             UNION ${PARTNER_SITE_IDS_SQL('$1')}`,
            [own],
        );
        if (ids.length === 0) return [];
        const points = await findBounded(this.connection.getRepository(ctx, TradingPoint), {
            where: {
                id: In(ids.map(r => r.id)),
                isActive: true,
                address: Not(''),
                customerStatus: 'active',
            },
            relations: ['contacts'],
            order: { name: 'ASC' },
        });
        const owners = await this.owners(ctx, [
            ...new Set(points.map(p => String(p.counterpartyId))),
        ]);
        const result: PartnerSite[] = [];
        for (const point of points) {
            const owner = String(point.counterpartyId);
            const name = owners.get(owner);
            if (name === undefined) continue;
            const isOwn = owner === own;
            if (
                !isOwn &&
                ctx.apiType === 'admin' &&
                !(await this.counterparties.findOneVisible(ctx, owner))
            ) {
                continue;
            }
            result.push({ point, counterpartyId: owner, counterpartyName: name, own: isOwn });
        }
        return result.sort((a, b) => Number(b.own) - Number(a.own));
    }

    async find(
        ctx: RequestContext,
        counterpartyId: string | number,
        tradingPointId: string | number,
    ): Promise<PartnerSite | null> {
        const all = await this.findForCounterparty(ctx, counterpartyId);
        return all.find(s => String(s.point.id) === String(tradingPointId)) ?? null;
    }

    // Membership only, no staff visibility filter: for the integrity guard of an order, whoever runs the transition.
    async isSiteOfPartner(
        ctx: RequestContext,
        counterpartyId: string | number,
        tradingPointId: string | number,
    ): Promise<boolean> {
        const rows = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT tp.id FROM trading_point tp
              WHERE tp.id::text = $2::text AND tp."isActive" AND tp.address <> ''
                AND tp."customerStatus" = 'active'
                AND (tp."counterpartyId"::text = $1::text
                     OR tp.id IN (${PARTNER_SITE_IDS_SQL('$1')}))`,
            [String(counterpartyId), String(tradingPointId)],
        );
        return rows.length > 0;
    }

    private async owners(ctx: RequestContext, ids: string[]): Promise<Map<string, string>> {
        if (ids.length === 0) return new Map();
        const rows = await ctxQuery<Array<{ id: string; name: string | null }>>(
            this.connection,
            ctx,
            `SELECT c.id::text AS id, COALESCE(c."fullName", c."shortName") AS name
               FROM counterparty c WHERE c.id::text = ANY($1)`,
            [ids],
        );
        return new Map(rows.map(r => [r.id, r.name ?? '']));
    }
}
