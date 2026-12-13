import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQueryBounded, findBounded } from 'shared';
import { In } from 'typeorm';

import type { Territory } from '../entities/territory.entity';
import { PartnerTerritoryMember } from '../entities/partner-territory-member.entity';
import { MEMBER_BATCH_LIMIT } from '../member-limits';

const live = (record: PartnerTerritoryMember, day: string): boolean =>
    record.validTo === null || record.validTo > day;

// A record that has not started by the day is withdrawn: it never covered anything; the rest end on the day.
export async function endMembers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    records: readonly PartnerTerritoryMember[],
    day: string,
): Promise<PartnerTerritoryMember[]> {
    const repo = connection.getRepository(ctx, PartnerTerritoryMember);
    const withdrawn = records.filter(record => record.validFrom >= day);
    const closing = records.filter(record => record.validFrom < day);
    const result = withdrawn.map(record => new PartnerTerritoryMember({ ...record, validTo: day }));
    if (withdrawn.length > 0) await repo.remove([...withdrawn]);
    for (const record of closing) record.validTo = day;
    return [...(await repo.save(closing)), ...result];
}

// Under the channel lock; `day` is the day the membership ends.
export async function closeMembers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    territory: Territory,
    partnerIds: readonly number[],
    day: string,
): Promise<PartnerTerritoryMember[]> {
    const isProduct = territory.type === 'product';
    const territoryId = Number(territory.id);
    // A closed partner leaves the whole channel: the running record and a scheduled move alike.
    const found = await findBounded(
        connection.getRepository(ctx, PartnerTerritoryMember),
        {
            where: isProduct
                ? { territoryId, partnerId: In([...partnerIds]) }
                : {
                      channelId: territory.channelId,
                      kind: 'primary',
                      partnerId: In([...partnerIds]),
                  },
        },
        MEMBER_BATCH_LIMIT * 20,
    );
    const records = found.filter(record =>
        isProduct ? record.validTo === null : live(record, day),
    );
    const missing = partnerIds.filter(
        id => !records.some(r => r.partnerId === id && r.territoryId === territoryId),
    );
    if (missing.length > 0) {
        throw new UserInputError(`Not current members of this territory: ${missing.join(', ')}`);
    }
    if (!isProduct) await assertNoLiveCounterparty(connection, ctx, partnerIds);
    return endMembers(connection, ctx, records, day);
}

async function assertNoLiveCounterparty(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerIds: readonly number[],
): Promise<void> {
    const active = await ctxQueryBounded<{ id: number }>(
        connection,
        ctx,
        `SELECT p.id FROM partner p
          WHERE p.id = ANY($1::int[]) AND p.status = 'active' AND p."retiredIntoPartnerId" IS NULL
            AND EXISTS (SELECT 1 FROM partner_counterparty pc
                          JOIN counterparty c ON c.id = pc."counterpartyId"
                         WHERE pc."partnerId" = p.id AND pc."validTo" IS NULL AND c."isActive" = true)`,
        [[...partnerIds]],
        MEMBER_BATCH_LIMIT,
    );
    if (active.length > 0) {
        throw new UserInputError(
            `A partner with an active counterparty can only be moved, not closed: ${active.map(p => p.id).join(', ')}`,
        );
    }
}
