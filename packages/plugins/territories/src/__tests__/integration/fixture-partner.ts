import type { DataSource } from 'typeorm';
import {
    Partner,
    PartnerCounterparty,
    PartnerMembershipPort,
    unlinkLockKey,
} from '@mivend/plugin-partners';
import type { PartnerScopeService } from '@mivend/plugin-partners';
import { withAggregateLock } from 'shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { PartnerMembershipSyncService } from '../../partner-territory/partner-membership-sync.service';
import type { ProductSliceService } from '../../product/product-slice.service';
import { PartnerTerritoryBackfillService } from '../../partner-territory/partner-territory-backfill.service';
import type { PartnerTerritoryMemberService } from '../../partner-territory/partner-territory-member.service';
import { TerritoryParityService } from '../../partner-territory/territory-parity.service';
import { PartnerTerritoryReadService } from '../../partner-territory/partner-territory-read.service';
import type { EffectiveDateService } from '../../effective-date.service';
import type { TerritoryScopeService } from '../../territory-scope.service';

export interface PartnerFixture {
    members: PartnerTerritoryMemberService;
    sync: PartnerMembershipSyncService;
    // A structure operation as the partners plugin runs it: the partner locks first, then the work in the same transaction.
    structure: (
        ctx: RequestContext,
        partnerIds: number[],
        work: (tx: RequestContext) => Promise<void>,
    ) => Promise<void>;
    backfill: PartnerTerritoryBackfillService;
    read: PartnerTerritoryReadService;
    parity: TerritoryParityService;
    // Mutable partner scope of the caller; default the whole company.
    scope: { all: boolean; administratorIds: string[] };
    partner: (name: string, ownerId?: string | null) => Promise<Partner>;
    link: (
        partnerId: number,
        counterpartyId: number,
        from?: string,
        to?: string | null,
    ) => Promise<void>;
}

export function partnerFixture(
    dataSource: DataSource,
    connection: TransactionalConnection,
    scopes: TerritoryScopeService,
    dates: EffectiveDateService,
    members: PartnerTerritoryMemberService,
    scope: { all: boolean; administratorIds: string[] },
    partnerScopes: PartnerScopeService,
    slices: ProductSliceService,
): PartnerFixture {
    let sequence = 0;
    const lock = (
        ctx: RequestContext,
        keys: string[],
        work: (tx: RequestContext) => Promise<void>,
    ): Promise<void> =>
        keys.length === 0
            ? work(ctx)
            : withAggregateLock(connection, ctx, keys[0], tx => lock(tx, keys.slice(1), work));
    return {
        members,
        sync: new PartnerMembershipSyncService(
            connection,
            new PartnerMembershipPort(),
            members,
            slices,
            dates,
        ),
        structure: (ctx, partnerIds, work) =>
            lock(ctx, [...partnerIds].sort((a, b) => a - b).map(unlinkLockKey), work),
        backfill: new PartnerTerritoryBackfillService(
            connection,
            scopes,
            partnerScopes,
            members,
            dates,
        ),
        read: new PartnerTerritoryReadService(connection, scopes, partnerScopes),
        parity: new TerritoryParityService(connection, scopes, partnerScopes),
        scope,
        partner: async (name, ownerId = null) => {
            sequence += 1;
            return dataSource.getRepository(Partner).save(
                new Partner({
                    number: `9${String(sequence).padStart(6, '0')}`,
                    name,
                    responsibleAdministratorId: ownerId,
                }),
            );
        },
        link: async (partnerId, counterpartyId, from = '2020-01-01', to = null) => {
            await dataSource
                .getRepository(PartnerCounterparty)
                .insert({ partnerId, counterpartyId, validFrom: from, validTo: to });
        },
    };
}
