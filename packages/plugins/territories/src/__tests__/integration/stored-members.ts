import { TerritoryMember } from '../../entities/territory-member.entity';
import { Territory } from '../../entities/territory.entity';
import type { Fixture } from './fixture-types';

// The stored counterparty member is read-only history now; this seeds one the way the old writer left it.
export async function seedStored(
    f: Pick<Fixture, 'dataSource'>,
    territoryId: number,
    counterpartyIds: readonly number[],
    validFrom: string,
): Promise<void> {
    const territory = await f.dataSource
        .getRepository(Territory)
        .findOneByOrFail({ id: territoryId });
    await f.dataSource.getRepository(TerritoryMember).save(
        counterpartyIds.map(
            counterpartyId =>
                new TerritoryMember({
                    territoryId,
                    counterpartyId,
                    channelId: territory.channelId,
                    kind: territory.type,
                    validFrom,
                    validTo: null,
                }),
        ),
    );
}
