import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { Counterparty } from '@mivend/plugin-counterparty';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import type { Territory } from './entities/territory.entity';
import { TerritoryMember } from './entities/territory-member.entity';
import { MEMBER_BATCH_LIMIT } from './member-limits';

const live = (record: TerritoryMember, day: string): boolean =>
    record.validTo === null || record.validTo > day;

// Under the channel lock. `day` is today for a primary territory, the next plan boundary for a product one.
export async function closeMembers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    territory: Territory,
    ids: readonly number[],
    day: string,
): Promise<TerritoryMember[]> {
    const isProduct = territory.type === 'product';
    const territoryId = Number(territory.id);
    const repo = connection.getRepository(ctx, TerritoryMember);
    // A closed customer leaves the whole channel: the running record and a scheduled move alike.
    const found = await findBounded(
        repo,
        {
            where: isProduct
                ? { territoryId, counterpartyId: In([...ids]) }
                : { channelId: territory.channelId, kind: 'primary', counterpartyId: In([...ids]) },
        },
        MEMBER_BATCH_LIMIT * 20,
    );
    const records = found.filter(record =>
        isProduct ? record.validTo === null : live(record, day),
    );
    const missing = ids.filter(
        id => !records.some(r => r.counterpartyId === id && r.territoryId === territoryId),
    );
    if (missing.length > 0) {
        throw new UserInputError(`Not current members of this territory: ${missing.join(', ')}`);
    }
    if (!isProduct) await assertInactive(connection, ctx, ids);
    // A record that has not started by the day is withdrawn: it never covered anything.
    const withdrawn = records.filter(record => record.validFrom >= day);
    const closing = records.filter(record => record.validFrom < day);
    const result = withdrawn.map(record => new TerritoryMember({ ...record, validTo: day }));
    if (withdrawn.length > 0) await repo.remove(withdrawn);
    for (const record of closing) record.validTo = day;
    return [...(await repo.save(closing)), ...result];
}

async function assertInactive(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ids: readonly number[],
): Promise<void> {
    const active = await findBounded(
        connection.getRepository(ctx, Counterparty),
        { where: { id: In([...ids]), isActive: true }, select: { id: true } },
        MEMBER_BATCH_LIMIT,
    );
    if (active.length > 0) {
        throw new UserInputError(
            `An active counterparty can only be moved, not closed: ${active.map(c => c.id).join(', ')}`,
        );
    }
}
