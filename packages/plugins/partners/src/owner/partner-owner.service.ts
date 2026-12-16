import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { PartnerOwnerAssignment } from '../entities/partner-owner-assignment.entity';
import { Partner } from '../entities/partner.entity';
import { PartnerRefusalError } from '../partner-errors';
import { unlinkLockKey } from '../partner-link.service';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import { PartnerScopeService } from '../partner-scope.service';
import { planOwnerChange, type OwnerRecord } from './partner-owner-rules';
import { PartnerOwnerLookupService } from './partner-owner-lookup.service';
import { StaffPositionService } from './staff-position.service';

const CHAIN_CEILING = 1_000;

// Writes the dated individual account owner; the effective owner itself is derived on read and never stored.
@Injectable()
export class PartnerOwnerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly positions: StaffPositionService,
        private readonly lookup: PartnerOwnerLookupService,
        private readonly log: PartnerStructureLogService,
    ) {}

    // administratorId null clears the individual assignment: the primary territory's owner applies again.
    async change(
        ctx: RequestContext,
        partnerId: number,
        administratorId: string | null,
        validFrom: string | null | undefined,
    ): Promise<void> {
        await withAggregateLock(this.connection, ctx, unlinkLockKey(partnerId), async tx => {
            const partner = await this.connection
                .getRepository(tx, Partner)
                .createQueryBuilder('p')
                .setLock('pessimistic_write')
                .where('p.id = :id', { id: partnerId })
                .getOne();
            if (!partner) throw new EntityNotFoundError('Partner', partnerId);
            if (partner.retiredIntoPartnerId !== null)
                throw new PartnerRefusalError('partnerRetired');
            await this.scopes.assertCanWrite(tx, partner);
            if (administratorId === null) await this.scopes.assertWholeCompanyPartners(tx);
            else await this.scopes.assertCanOwn(tx, administratorId);
            const positionId =
                administratorId === null
                    ? null
                    : await this.positions.ensureFor(tx, administratorId);
            const records = await this.chain(tx, partnerId);
            const today = await this.lookup.today(tx);
            const plan = planOwnerChange(records, positionId, validFrom ?? today, today);
            const repo = this.connection.getRepository(tx, PartnerOwnerAssignment);
            const open = records.find(r => r.validTo === null);
            const holders = await this.holders(tx, [open?.positionId, positionId]);
            if (plan.deleteId !== null) await repo.delete(plan.deleteId);
            if (plan.closeId !== null) await repo.update(plan.closeId, { validTo: plan.closeAt });
            if (plan.insert) {
                await repo.save(
                    new PartnerOwnerAssignment({
                        partnerId,
                        ...plan.insert,
                        createdByAdministratorId: await this.scopes.currentAdministratorId(tx),
                    }),
                );
            }
            await this.log.record(tx, {
                operation: 'owner-change',
                reason: 'Responsible manager changed',
                partnerIds: [partnerId],
                counterpartyIds: [],
                effectiveDate: validFrom ?? today,
                details: {
                    ownerFromAdministratorId: holders.get(open?.positionId ?? -1) ?? null,
                    ownerToAdministratorId: holders.get(positionId ?? -1) ?? null,
                },
            });
        });
    }

    // A new partner starts with one open assignment from today; no chain exists yet, so nothing else is read.
    async assignInitial(
        ctx: RequestContext,
        partnerId: number,
        administratorId: string | null,
        createdBy: string | null,
    ): Promise<void> {
        if (administratorId === null) return;
        const positionId = await this.positions.ensureFor(ctx, administratorId);
        await this.connection.getRepository(ctx, PartnerOwnerAssignment).save(
            new PartnerOwnerAssignment({
                partnerId,
                positionId,
                validFrom: await this.lookup.today(ctx),
                createdByAdministratorId: createdBy,
            }),
        );
    }

    // A split partner keeps the individual owner of its source; a territory owner follows the copied membership.
    async copyOpen(ctx: RequestContext, fromId: number, toId: number): Promise<void> {
        await this.connection.getRepository(ctx, PartnerOwnerAssignment).query(
            `INSERT INTO "partner_owner_assignment" ("uuid", "partnerId", "positionId", "validFrom", "createdByAdministratorId")
             SELECT gen_random_uuid(), $2, "positionId", "validFrom", "createdByAdministratorId"
             FROM "partner_owner_assignment" WHERE "partnerId" = $1 AND "validTo" IS NULL`,
            [fromId, toId],
        );
    }

    private async holders(
        ctx: RequestContext,
        positionIds: Array<number | null | undefined>,
    ): Promise<Map<number, string | null>> {
        const ids = positionIds.filter((id): id is number => typeof id === 'number');
        if (!ids.length) return new Map();
        const rows = await ctxQueryBounded<{ id: number; administratorId: string | null }>(
            this.connection,
            ctx,
            `SELECT "id", "administratorId" FROM "staff_position" WHERE "id" = ANY($1::int[])`,
            [ids],
            2,
        );
        return new Map(rows.map(r => [Number(r.id), r.administratorId]));
    }

    private async chain(ctx: RequestContext, partnerId: number): Promise<OwnerRecord[]> {
        const rows = await ctxQueryBounded<{
            id: number;
            positionId: number;
            validFrom: string;
            validTo: string | null;
        }>(
            this.connection,
            ctx,
            `SELECT "id", "positionId", "validFrom"::text AS "validFrom", "validTo"::text AS "validTo"
             FROM "partner_owner_assignment" WHERE "partnerId" = $1`,
            [partnerId],
            CHAIN_CEILING,
        );
        return rows.map(r => ({ ...r, id: Number(r.id), positionId: Number(r.positionId) }));
    }
}
