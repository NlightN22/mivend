import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { In, IsNull } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';

export interface CounterpartySnapshot {
    customerNamesForSearch: string | null;
    partnerIds: string[] | null;
    partnerNames: string | null;
}

const EMPTY: CounterpartySnapshot = {
    customerNamesForSearch: null,
    partnerIds: null,
    partnerNames: null,
};

// What the registry row remembers about the named counterparties: their names for search and the partners they belong to today.
export async function snapshotCounterparties(
    connection: TransactionalConnection,
    ctx: RequestContext,
    counterpartyIds: string[] | null,
): Promise<CounterpartySnapshot> {
    const ids = (counterpartyIds ?? []).map(Number).filter(Number.isSafeInteger);
    if (ids.length === 0) return EMPTY;
    const counterparties = await connection
        .getRepository(ctx, Counterparty)
        .findBy({ id: In(ids) });
    // unbounded-ok: at most one current partner link per counterparty of one grant
    const links = await connection
        .getRepository(ctx, PartnerCounterparty)
        .createQueryBuilder('link')
        .select('DISTINCT link.partnerId', 'partnerId')
        .where('link.counterpartyId IN (:...ids)', { ids })
        .andWhere('link.validFrom <= CURRENT_DATE')
        .andWhere('(link.validTo IS NULL OR link.validTo > CURRENT_DATE)')
        .getRawMany<{ partnerId: number }>();
    const partners = links.length
        ? await connection.getRepository(ctx, Partner).find({
              where: {
                  id: In(links.map(l => Number(l.partnerId))),
                  retiredIntoPartnerId: IsNull(),
              },
              select: { id: true, name: true },
              order: { id: 'ASC' },
          })
        : [];
    return {
        customerNamesForSearch: counterparties.map(c => c.legalName).join(', ') || null,
        partnerIds: partners.length ? partners.map(p => String(p.id)) : null,
        partnerNames: partners.length ? partners.map(p => p.name).join(', ') : null,
    };
}
