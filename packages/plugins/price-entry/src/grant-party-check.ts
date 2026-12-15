import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import type { ID } from '@vendure/common/lib/shared-types';
import { AccessScopeService, seesClientNames } from '@mivend/plugin-access-control';
import { applyCounterpartyVisibilityScope, Counterparty } from '@mivend/plugin-counterparty';
import { PartnerCounterparty } from '@mivend/plugin-partners';
import { In } from 'typeorm';

import { currentLinkSql } from './partner-link-sql';

const PARTY_REFUSED =
    'A counterparty is not visible to you or does not belong to the chosen partner';

// Every named counterparty must be visible to the caller and, with a partner chosen, linked to it today.
export async function assertNamedParties(
    connection: TransactionalConnection,
    accessScope: AccessScopeService,
    ctx: RequestContext,
    counterpartyIds: string[],
    partnerId?: ID | null,
): Promise<void> {
    if (counterpartyIds.length === 0) return;
    if (!seesClientNames(ctx)) throw new UserInputError(PARTY_REFUSED);
    if (!counterpartyIds.every(id => /^[0-9]{1,9}$/.test(String(id)))) {
        throw new UserInputError(PARTY_REFUSED);
    }
    const qb = connection
        .getRepository(ctx, Counterparty)
        .createQueryBuilder('c')
        .where({ id: In(counterpartyIds) });
    if (partnerId) {
        qb.innerJoin(
            PartnerCounterparty,
            'pl',
            `pl.counterpartyId = c.id AND pl.partnerId = :chosenPartner AND ${currentLinkSql('pl')}`,
            { chosenPartner: Number(partnerId) || 0 },
        );
    }
    await applyCounterpartyVisibilityScope(accessScope, ctx, qb);
    if ((await qb.getCount()) !== new Set(counterpartyIds).size) {
        throw new UserInputError(PARTY_REFUSED);
    }
}
