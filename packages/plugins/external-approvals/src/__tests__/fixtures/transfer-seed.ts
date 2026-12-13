import { Counterparty } from '@mivend/plugin-counterparty';
import { Partner, PartnerCounterparty } from '@mivend/plugin-partners';
import {
    SalesChannel,
    PartnerTerritoryMember,
    Territory,
    TerritoryTransferRequest,
} from '@mivend/plugin-territories';
import type { DataSource } from 'typeorm';

export interface Seed {
    transferId: number;
    transferUuid: string;
    counterpartyId: number;
    fromId: number;
    toId: number;
}

// One submitted counterparty transfer between two territories with different heads.
export async function seedSubmittedTransfer(dataSource: DataSource): Promise<Seed> {
    const channel = await dataSource
        .getRepository(SalesChannel)
        .save(new SalesChannel({ name: 'b2b', active: true }));
    const make = (name: string, head: string): Promise<Territory> =>
        dataSource.getRepository(Territory).save(
            new Territory({
                name,
                departmentErpId: 'dept-1',
                channelId: Number(channel.id),
                headAdministratorId: head,
            }),
        );
    const from = await make('From', '1');
    const to = await make('To', '2');
    const cp = await dataSource.getRepository(Counterparty).save(
        new Counterparty({
            erpId: 'cp-1',
            legalName: 'Legal 1',
            shortName: 'Short 1',
            isActive: true,
        } as never),
    );
    const partner = await dataSource
        .getRepository(Partner)
        .save(new Partner({ number: '9000001', name: 'Partner 1' }));
    await dataSource.getRepository(PartnerCounterparty).insert({
        partnerId: Number(partner.id),
        counterpartyId: Number(cp.id),
        validFrom: '2020-01-01',
        validTo: null,
    });
    await dataSource.getRepository(PartnerTerritoryMember).save(
        new PartnerTerritoryMember({
            territoryId: Number(from.id),
            partnerId: Number(partner.id),
            channelId: Number(channel.id),
            kind: 'primary',
            validFrom: '2026-01-01',
            validTo: null,
        }),
    );
    const transfer = await dataSource.getRepository(TerritoryTransferRequest).save(
        new TerritoryTransferRequest({
            number: '0010000001',
            fromTerritoryId: Number(from.id),
            toTerritoryId: Number(to.id),
            channelId: Number(channel.id),
            partners: [
                {
                    partnerId: Number(partner.id),
                    partnerUuid: partner.uuid,
                    number: '9000001',
                    name: 'Partner 1',
                },
            ],
            counterparties: [{ counterpartyId: Number(cp.id), erpId: 'cp-1', name: 'Short 1' }],
            reason: 'Rebalance',
            effectiveDate: '2099-01-01',
            status: 'submitted',
            version: 1,
            initiatorAdministratorId: '1',
            initiatorErpId: 'erp-1',
            receivingHeadAdministratorId: '2',
            receivingHeadErpId: 'erp-2',
        }),
    );
    return {
        transferId: Number(transfer.id),
        transferUuid: transfer.uuid,
        counterpartyId: Number(cp.id),
        fromId: Number(from.id),
        toId: Number(to.id),
    };
}
