import { TerritoryMember } from '../../entities/territory-member.entity';
import { TerritoryTransferRequest } from '../../entities/territory-transfer-request.entity';
import type { Fixture } from './fixture';

interface TransferHelpers {
    membersOf: (counterpartyId: number) => Promise<TerritoryMember[]>;
    openTerritory: (counterpartyId: number) => Promise<number | undefined>;
    statusOf: (id: number) => Promise<string>;
    member: (territoryId: number, active?: boolean) => Promise<number>;
    approve: (transferId: number) => ReturnType<Fixture['transferApply']['applyDecision']>;
}

// The fixture is read lazily: it exists only after the suite's beforeAll.
export function transferHelpers(fixture: () => Fixture): TransferHelpers {
    const membersOf = (counterpartyId: number): Promise<TerritoryMember[]> =>
        fixture()
            .dataSource.getRepository(TerritoryMember)
            .find({ where: { counterpartyId }, order: { id: 'ASC' } });
    return {
        membersOf,
        openTerritory: async (counterpartyId: number): Promise<number | undefined> =>
            (await membersOf(counterpartyId)).find(m => m.validTo === null)?.territoryId,
        statusOf: async (id: number): Promise<string> =>
            (
                await fixture()
                    .dataSource.getRepository(TerritoryTransferRequest)
                    .findOneByOrFail({ id })
            ).status,
        member: async (territoryId: number, active = true): Promise<number> => {
            const f = fixture();
            const cp = Number((await f.counterparty(active)).id);
            await f.members.add(f.ctx, territoryId, [cp], '2026-01-01');
            return cp;
        },
        approve: (transferId: number) => {
            const f = fixture();
            return f.transferApply.applyDecision(f.ctx, {
                transferId,
                version: 1,
                outcome: 'approved',
                comment: null,
            });
        },
    };
}
