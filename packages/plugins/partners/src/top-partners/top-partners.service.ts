import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { SalesTopSetsService, type SalesTopSetsCard } from '@mivend/plugin-analytics';
import { getRawManyBounded, QueryTooLargeError } from 'shared';

import { PartnerReadService } from '../partner-read.service';
import { PartnerScopeService } from '../partner-scope.service';
import { currentLinks } from './top-partners-sql';

export const PARTNER_CEILING = 10_000;

export interface TopPartnersInput {
    from: Date;
    to: Date;
    timeZone?: string | null;
}

export interface TopPartnersRow {
    rank: number;
    partnerId: string;
    partnerNumber: string;
    partnerName: string;
    amount: string;
    monthly: string[];
}

export interface TopPartnersCard extends Omit<SalesTopSetsCard, 'currencies'> {
    currencies: Array<
        Omit<SalesTopSetsCard['currencies'][number], 'rows'> & { rows: TopPartnersRow[] }
    >;
}

interface PartnerRow {
    id: number;
    number: string;
    name: string;
}

// Partners the caller may see, each as the set of its counterparties linked today; analytics counts only those the caller sees.
@Injectable()
export class TopPartnersService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly scopes: PartnerScopeService,
        private readonly ranking: SalesTopSetsService,
    ) {}

    async query(ctx: RequestContext, input: TopPartnersInput): Promise<TopPartnersCard> {
        try {
            const scope = await this.scopes.resolve(ctx);
            const qb = (await this.partners.baseQuery(ctx, scope))
                .select('"p"."id"', 'id')
                .addSelect('"p"."number"', 'number')
                .addSelect('"p"."name"', 'name');
            const rows = await getRawManyBounded<PartnerRow>(qb, PARTNER_CEILING);
            const links = await currentLinks(
                this.connection,
                ctx,
                rows.map(r => Number(r.id)),
            );
            const byPartner = new Map<string, string[]>();
            for (const { partnerId, erpId } of links) {
                const key = String(partnerId);
                byPartner.set(key, [...(byPartner.get(key) ?? []), erpId]);
            }
            const card = await this.ranking.query(ctx, {
                sets: rows.flatMap(r =>
                    byPartner.has(String(r.id))
                        ? [
                              {
                                  setId: String(r.id),
                                  counterpartyErpIds: byPartner.get(String(r.id)) ?? [],
                              },
                          ]
                        : [],
                ),
                ...input,
            });
            const named = new Map(rows.map(r => [String(r.id), r]));
            return {
                ...card,
                currencies: card.currencies.map(currency => ({
                    ...currency,
                    rows: currency.rows.map(row => ({
                        rank: row.rank,
                        partnerId: row.setId,
                        partnerNumber: named.get(row.setId)?.number ?? '',
                        partnerName: named.get(row.setId)?.name ?? '',
                        amount: row.amount,
                        monthly: row.monthly,
                    })),
                })),
            };
        } catch (error) {
            if (!(error instanceof QueryTooLargeError)) throw error;
            return {
                state: 'TOO_LARGE',
                months: [],
                currencies: [],
                unresolvedCurrencies: [],
                partiallyVisible: false,
            };
        }
    }
}
