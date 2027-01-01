import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { PartnerRefusalError } from '../partner-errors';
import { PartnerOwnerLookupService } from '../owner/partner-owner-lookup.service';
import { PartnerReadService } from '../partner-read.service';
import { PartnerScopeService } from '../partner-scope.service';
import { administratorNames } from './administrator-names';
import { PartnerBlock } from './entities/partner-block.entity';
import { canRemoveBlock, deriveSetterLevel, type BlockLevel } from './block-rules';
import { partnerRiskLockKey } from './partner-risk.service';

const MAX_REASON = 1000;
const BLOCK_CEILING = 200;

export interface PartnerBlockDto extends Omit<PartnerBlock, 'assignUuid'> {
    setByName: string | null;
    removedByName: string | null;
    active: boolean;
    canRemove: boolean;
}

export interface PartnerBlockListDto {
    mySetLevel: BlockLevel | null;
    items: PartnerBlockDto[];
}

interface Actor {
    administratorId: string;
    level: BlockLevel | null;
    teamIds: ReadonlySet<string>;
}

// The stop flags of a partner: several may coexist, each remembers who set it at which level; rows are never deleted.
@Injectable()
export class PartnerBlockService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly partners: PartnerReadService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerLookupService,
        private readonly hierarchy: ReportingHierarchyService,
        private readonly numbering: NumberingService,
    ) {}

    async list(
        ctx: RequestContext,
        partnerId: number,
        take?: number | null,
    ): Promise<PartnerBlockListDto> {
        await this.assertVisible(ctx, partnerId);
        const rows = await this.connection.getRepository(ctx, PartnerBlock).find({
            where: { partnerId },
            order: { id: 'DESC' },
            take: Math.min(Math.max(take ?? BLOCK_CEILING, 0), BLOCK_CEILING),
        });
        const names = await administratorNames(
            this.connection,
            ctx,
            rows.flatMap(r => [r.setByAdministratorId, r.removedByAdministratorId]),
        );
        const actor = await this.actor(ctx, partnerId);
        const name = (id: string | null): string | null => (id ? (names.get(id) ?? null) : null);
        return {
            mySetLevel: actor?.level ?? null,
            items: rows.map(row => ({
                ...row,
                setByName: name(row.setByAdministratorId),
                removedByName: name(row.removedByAdministratorId),
                active: row.removedAt === null,
                canRemove:
                    row.removedAt === null &&
                    !!actor &&
                    canRemoveBlock(
                        {
                            level: row.level as BlockLevel,
                            setByAdministratorId: row.setByAdministratorId,
                        },
                        actor,
                    ),
            })),
        };
    }

    async set(ctx: RequestContext, partnerId: number, reason: string): Promise<PartnerBlock> {
        const text = this.reasonOf(reason);
        await this.assertVisible(ctx, partnerId);
        return withAggregateLock(
            this.connection,
            ctx,
            partnerRiskLockKey(partnerId),
            async txCtx => {
                const actor = await this.actor(txCtx, partnerId);
                if (!actor?.level) throw new PartnerRefusalError('blockNotAllowed');
                return this.connection.getRepository(txCtx, PartnerBlock).save(
                    new PartnerBlock({
                        number: await this.numbering.next(txCtx, 'partner-block'),
                        partnerId,
                        level: actor.level,
                        setByAdministratorId: actor.administratorId,
                        setAt: new Date(),
                        reason: text,
                    }),
                );
            },
        );
    }

    async remove(ctx: RequestContext, blockId: number, reason: string): Promise<PartnerBlock> {
        const text = this.reasonOf(reason);
        const known = await this.connection
            .getRepository(ctx, PartnerBlock)
            .findOne({ where: { id: blockId } });
        if (!known) throw new PartnerRefusalError('blockUnknown');
        await this.assertVisible(ctx, known.partnerId, 'blockUnknown');
        return withAggregateLock(
            this.connection,
            ctx,
            partnerRiskLockKey(known.partnerId),
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, PartnerBlock);
                const block = await repo.findOne({ where: { id: blockId } });
                if (!block) throw new PartnerRefusalError('blockUnknown');
                if (block.removedAt) throw new PartnerRefusalError('blockAlreadyRemoved');
                const actor = await this.actor(txCtx, block.partnerId);
                const allowed =
                    !!actor &&
                    canRemoveBlock(
                        {
                            level: block.level as BlockLevel,
                            setByAdministratorId: block.setByAdministratorId,
                        },
                        actor,
                    );
                if (!allowed) throw new PartnerRefusalError('blockNotRemovable');
                await repo.update(
                    { id: block.id },
                    {
                        removedByAdministratorId: actor?.administratorId ?? null,
                        removedByLevel: actor?.level ?? null,
                        removedAt: new Date(),
                        removalReason: text,
                    },
                );
                return repo.findOneOrFail({ where: { id: blockId } });
            },
        );
    }

    // The ids of partners that have at least one active block, for the order checks.
    async activeBlocksOfCounterparty(
        ctx: RequestContext,
        counterpartyId: number,
    ): Promise<Array<{ number: string; level: string }>> {
        return ctxQueryBounded<{ number: string; level: string }>(
            this.connection,
            ctx,
            `SELECT b."number", b."level" FROM "partner_block" b
             JOIN "partner_counterparty" pc ON pc."partnerId" = b."partnerId" AND pc."validTo" IS NULL
             WHERE pc."counterpartyId" = $1 AND b."removedAt" IS NULL ORDER BY b."id"`,
            [counterpartyId],
            BLOCK_CEILING,
        );
    }

    private async actor(ctx: RequestContext, partnerId: number): Promise<Actor | null> {
        const administratorId = await this.scopes.currentAdministratorId(ctx);
        if (!administratorId) return null;
        const owner = (await this.owners.ownersOf(ctx, [partnerId])).get(partnerId) ?? null;
        const team = new Set((await this.hierarchy.team(ctx, administratorId)).administratorIds);
        const level = deriveSetterLevel({
            hasSecurityRight: ctx.userHasPermissions([
                CustomPermission.PartnerSecurityLevel.Permission,
            ]),
            isOwner: owner === administratorId,
            ownerInTeam: owner !== null && team.has(owner),
        });
        return { administratorId, level, teamIds: team };
    }

    private reasonOf(reason: string): string {
        const text = reason.trim();
        if (!text) throw new PartnerRefusalError('reasonRequired');
        if (text.length > MAX_REASON) throw new PartnerRefusalError('lifecycleTextTooLong');
        return text;
    }

    private async assertVisible(
        ctx: RequestContext,
        partnerId: number,
        code: 'riskPartnerUnknown' | 'blockUnknown' = 'riskPartnerUnknown',
    ): Promise<void> {
        if (!(await this.partners.get(ctx, partnerId))) throw new PartnerRefusalError(code);
    }
}
