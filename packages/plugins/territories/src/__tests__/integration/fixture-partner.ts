import type { DataSource } from 'typeorm';
import {
    Partner,
    PartnerCounterparty,
    PartnerMembershipPort,
    PartnerOwnerLookupService,
    unlinkLockKey,
} from '@mivend/plugin-partners';
import type { PartnerScopeService } from '@mivend/plugin-partners';
import type { CounterpartyService } from '@mivend/plugin-counterparty';
import { lockAggregates } from 'shared';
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
    // What mergePartners does to the source before the hook: retire it, in the structure transaction.
    merge: (ctx: RequestContext, source: number, target: number) => Promise<void>;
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
    counterparties: CounterpartyService,
): PartnerFixture {
    let sequence = 0;
    const lock = (
        ctx: RequestContext,
        keys: string[],
        work: (tx: RequestContext) => Promise<void>,
    ): Promise<void> =>
        connection.withTransaction(ctx, async tx => {
            await lockAggregates(connection, tx, keys);
            await work(tx);
        });
    const sync = new PartnerMembershipSyncService(
        connection,
        new PartnerMembershipPort(),
        members,
        slices,
        dates,
    );
    return {
        members,
        sync,
        merge: (ctx, source, target) =>
            lock(ctx, [source, target].map(unlinkLockKey), async tx => {
                await connection
                    .getRepository(tx, Partner)
                    .update({ id: source }, { retiredIntoPartnerId: target, status: 'inactive' });
                await sync.merge(tx, source, target);
            }),
        structure: (ctx, partnerIds, work) => lock(ctx, partnerIds.map(unlinkLockKey), work),
        backfill: new PartnerTerritoryBackfillService(
            connection,
            scopes,
            partnerScopes,
            members,
            dates,
        ),
        read: new PartnerTerritoryReadService(
            connection,
            scopes,
            partnerScopes,
            new PartnerOwnerLookupService(connection),
            counterparties,
        ),
        parity: new TerritoryParityService(connection, scopes, partnerScopes),
        scope,
        partner: async (name, ownerId = null) => {
            sequence += 1;
            const saved = await dataSource
                .getRepository(Partner)
                .save(new Partner({ number: `9${String(sequence).padStart(6, '0')}`, name }));
            if (ownerId !== null) {
                await dataSource.query(
                    `INSERT INTO "staff_position" ("uuid", "name", "administratorId") VALUES (gen_random_uuid(), $1, $1)
                     ON CONFLICT ("administratorId") WHERE "administratorId" IS NOT NULL DO NOTHING`,
                    [ownerId],
                );
                await dataSource.query(
                    `INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom")
                     SELECT gen_random_uuid(), $1, "id", CURRENT_DATE FROM "staff_position" WHERE "administratorId" = $2`,
                    [saved.id, ownerId],
                );
            }
            return saved;
        },
        link: async (partnerId, counterpartyId, from = '2020-01-01', to = null) => {
            await dataSource
                .getRepository(PartnerCounterparty)
                .insert({ partnerId, counterpartyId, validFrom: from, validTo: to });
        },
    };
}
