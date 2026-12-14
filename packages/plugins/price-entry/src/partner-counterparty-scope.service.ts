import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { applyCounterpartyVisibilityScope, Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import type { ListFilter } from 'shared';

import { currentLinkSql, ENTRY_COUNTERPARTY_IDS_SQL } from './partner-link-sql';

// 'current': the links valid today. 'any': the registry matches on its filing-time snapshot, so an ended link still counts.
export type PartnerLinkPeriod = 'current' | 'any';

function pickedPartnerLists(filter: ListFilter | undefined): number[][] {
    if (!filter) return [];
    const own = (filter.partner as { in?: unknown[] } | undefined)?.in;
    const nested = (filter._and ?? []).flatMap(pickedPartnerLists);
    // A list with "Not specified" also asks for rows without a partner, which name no counterparty to check.
    if (!own || own.some(v => v === null || v === '')) return nested;
    const ids = own.map(String).filter(v => /^\d{1,9}$/.test(v));
    return [ids.map(Number), ...nested];
}

@Injectable()
export class PartnerCounterpartyScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
    ) {}

    // A row matches a picked partner only through a named counterparty of it that the caller may see.
    async narrow<T extends ObjectLiteral>(
        ctx: RequestContext,
        qb: SelectQueryBuilder<T>,
        filter: ListFilter | undefined,
        period: PartnerLinkPeriod,
    ): Promise<void> {
        for (const [index, ids] of pickedPartnerLists(filter).entries()) {
            const param = `seenPartners${index}`;
            const sub = qb
                .subQuery()
                .select('1')
                .from(Counterparty, 'c')
                .innerJoin(PartnerCounterparty, 'pl', 'pl.counterpartyId = c.id')
                .where(`c.id = ANY(${ENTRY_COUNTERPARTY_IDS_SQL})`)
                .andWhere(`pl.partnerId IN (:...${param})`);
            if (period === 'current') sub.andWhere(currentLinkSql('pl'));
            await applyCounterpartyVisibilityScope(
                this.accessScope,
                ctx,
                sub as unknown as SelectQueryBuilder<Counterparty>,
            );
            qb.andWhere(`EXISTS ${sub.getQuery()}`, {
                ...sub.getParameters(),
                [param]: ids.length ? ids : [0],
            });
        }
    }

    // The current partners of each row's visible counterparties, as one label per row.
    async nameRows(
        ctx: RequestContext,
        rows: { counterpartyIds: string[] | null; partnerNames?: string | null }[],
    ): Promise<void> {
        const ids = [...new Set(rows.flatMap(r => r.counterpartyIds ?? []))]
            .map(Number)
            .filter(Number.isSafeInteger);
        if (!ids.length) return;
        const qb = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .innerJoin(
                PartnerCounterparty,
                'pl',
                `pl.counterpartyId = c.id AND ${currentLinkSql('pl')}`,
            )
            .innerJoin(Partner, 'p', 'p.id = pl.partnerId AND p.retiredIntoPartnerId IS NULL')
            .where('c.id IN (:...namedIds)', { namedIds: ids });
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, qb);
        // unbounded-ok: the named counterparties of one page, one current link each
        const found = await qb
            .select('c.id', 'counterpartyId')
            .addSelect('p.name', 'name')
            .getRawMany<{ counterpartyId: number; name: string }>();
        const byCounterparty = new Map(found.map(f => [String(f.counterpartyId), f.name]));
        for (const row of rows) {
            const names = (row.counterpartyIds ?? []).flatMap(id => byCounterparty.get(id) ?? []);
            row.partnerNames = [...new Set(names)].sort().join(', ') || null;
        }
    }
}
