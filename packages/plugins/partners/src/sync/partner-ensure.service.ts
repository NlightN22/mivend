import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, lockAggregates } from 'shared';
import { IsNull, In } from 'typeorm';

import { Partner } from '../entities/partner.entity';
import { linkLockKey, PartnerLinkService, unlinkLockKey } from '../partner-link.service';
import { buildPopulation, DEFAULT_SIZE_LIMIT } from '../partner-population';
import { planComponent } from '../partner-population-plan';
import { PartnerCreditInitService } from '../partner-credit-init.service';
import { PartnerOwnerService } from '../owner/partner-owner.service';
import { PartnerScopeService } from '../partner-scope.service';
import { PartnerStructureLogService } from '../partner-structure-log.service';
import {
    PartnerComponentService,
    type Component,
    type ComponentNode,
} from './partner-component.service';
import {
    decideAction,
    eligibility,
    responsibleInScope,
    SYNC_NO_MANAGER,
    SYNC_REVIEW,
    SYNC_TOO_LARGE,
    type EnsureResult,
} from './partner-sync-rules';
import { PartnerSyncSettingsService } from './partner-sync-settings.service';

export const ENSURE_BATCH_MAX = 200;
const ATTEMPTS = 3;

export type EnsureOutcome = EnsureResult | { status: 'failed'; error: string };

export interface EnsureOptions {
    // A background run acts for the whole company; a person acts within their own scope.
    asSystem?: boolean;
}

interface Plan {
    nodeIds: number[];
    partnerIds: number[];
}

const planOf = (component: Component): Plan => ({
    nodeIds: component.nodes.map(n => n.id),
    partnerIds: [
        ...new Set(component.nodes.map(n => n.partnerId).filter((id): id is number => id !== null)),
    ].sort((a, b) => a - b),
});
const same = (a: number[], b: number[]): boolean => a.join() === b.join();

// Creates or joins the partner of a counterparty by the population's rule, one component at a time.
// Locks: partner locks ascending, then counterparty link locks; all reads of the component follow the locks.
@Injectable()
export class PartnerEnsureService {
    private readonly logger = new Logger('PartnerEnsure');

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerService,
        private readonly links: PartnerLinkService,
        private readonly log: PartnerStructureLogService,
        private readonly settings: PartnerSyncSettingsService,
        private readonly components: PartnerComponentService,
        private readonly credit: PartnerCreditInitService,
    ) {}

    async ensurePartnerForCounterparty(
        ctx: RequestContext,
        counterpartyId: number,
        options: EnsureOptions = {},
    ): Promise<EnsureResult> {
        const { groupErpId } = await this.settings.read(ctx);
        const configured = groupErpId !== null;
        for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
            const self = await this.components.loadOne(ctx, counterpartyId, groupErpId ?? '');
            if (self?.partnerId != null) return { status: 'existing', partnerId: self.partnerId };
            const reason = eligibility({
                exists: self !== null,
                groupConfigured: configured,
                inGroup: self?.inGroup ?? false,
                isActive: self?.isActive ?? false,
                taxId: self?.taxId ?? null,
            });
            if (reason) return { status: 'not-eligible', reason };
            const hint = await this.components.load(ctx, self!, groupErpId!);
            if (hint.tooLarge) return this.tooLarge(ctx, counterpartyId);
            const plan = planOf(hint);
            const result = await this.connection.withTransaction(ctx, tx =>
                this.locked(tx, counterpartyId, groupErpId!, plan, options),
            );
            if (result) return result;
        }
        throw new Error(`Partner structure around counterparty ${counterpartyId} keeps changing`);
    }

    async ensureBatch(
        ctx: RequestContext,
        counterpartyIds: readonly number[],
        options: EnsureOptions = {},
    ): Promise<Array<{ counterpartyId: number; outcome: EnsureOutcome }>> {
        if (counterpartyIds.length > ENSURE_BATCH_MAX) throw new UserInputError('Too many ids');
        const out: Array<{ counterpartyId: number; outcome: EnsureOutcome }> = [];
        for (const counterpartyId of [...new Set(counterpartyIds)].sort((a, b) => a - b)) {
            try {
                out.push({
                    counterpartyId,
                    outcome: await this.ensurePartnerForCounterparty(ctx, counterpartyId, options),
                });
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                this.logger.error(`Counterparty ${counterpartyId}: ${message}`);
                out.push({ counterpartyId, outcome: { status: 'failed', error: message } });
            }
        }
        return out;
    }

    // Null means the structure moved since the unlocked read and the caller reads again.
    private async locked(
        tx: RequestContext,
        counterpartyId: number,
        groupErpId: string,
        plan: Plan,
        options: EnsureOptions,
    ): Promise<EnsureResult | null> {
        await lockAggregates(this.connection, tx, plan.partnerIds.map(unlinkLockKey));
        await lockAggregates(this.connection, tx, plan.nodeIds.map(linkLockKey));
        const self = await this.components.loadOne(tx, counterpartyId, groupErpId);
        if (self?.partnerId != null) return { status: 'existing', partnerId: self.partnerId };
        if (!self || !self.inGroup) return null;
        const component = await this.components.load(tx, self, groupErpId);
        if (component.tooLarge) return this.tooLarge(tx, counterpartyId);
        const now = planOf(component);
        if (!same(now.nodeIds, plan.nodeIds) || !same(now.partnerIds, plan.partnerIds)) return null;
        const action = decideAction(now.partnerIds);
        if (action === 'review') return this.flag(tx, now.partnerIds, counterpartyId);
        const unlinked = component.nodes.filter(n => n.partnerId === null);
        if (action === 'join') return this.join(tx, now.partnerIds[0], unlinked);
        return this.create(tx, unlinked, self.id, options);
    }

    private async create(
        tx: RequestContext,
        unlinked: ComponentNode[],
        selfId: number,
        options: EnsureOptions,
    ): Promise<EnsureResult> {
        const built = buildPopulation(unlinked, DEFAULT_SIZE_LIMIT).find(c =>
            c.memberIds.includes(selfId),
        )!;
        const plan = planComponent(built);
        const scope = options.asSystem
            ? { all: true, administratorIds: [] }
            : await this.scopes.resolve(tx, true);
        const responsible = responsibleInScope(plan.ownerAdministratorId, scope);
        if (responsible === null) return this.noManager(tx, plan.counterpartyIds);
        const partner = await this.connection.getRepository(tx, Partner).save(
            new Partner({
                ...plan.partner,
                number: await this.numbering.next(tx, 'partner'),
            }),
        );
        const partnerId = Number(partner.id);
        await this.owners.assignInitial(
            tx,
            partnerId,
            responsible,
            await this.scopes.currentAdministratorId(tx),
        );
        await this.linkAll(tx, partnerId, plan.counterpartyIds, 'ensure');
        await this.credit.initNew(tx, partnerId);
        return { status: 'created', partnerId, linkedCounterpartyIds: plan.counterpartyIds };
    }

    private async join(
        tx: RequestContext,
        partnerId: number,
        unlinked: ComponentNode[],
    ): Promise<EnsureResult> {
        await this.links.assertActive(tx, partnerId);
        const ids = unlinked.map(n => n.id).sort((a, b) => a - b);
        await this.linkAll(tx, partnerId, ids, 'ensure');
        return { status: 'joined', partnerId };
    }

    private async linkAll(
        tx: RequestContext,
        partnerId: number,
        counterpartyIds: number[],
        reason: string,
    ): Promise<void> {
        const actor = await this.scopes.currentAdministratorId(tx);
        for (const id of counterpartyIds) await this.links.insertOpen(tx, partnerId, id, actor);
        await this.log.record(tx, {
            operation: 'populate-sync',
            reason,
            partnerIds: [partnerId],
            counterpartyIds,
        });
    }

    // One row per ownerless component, refreshed in place; the component's link locks are held, so writers serialize.
    private async noManager(tx: RequestContext, counterpartyIds: number[]): Promise<EnsureResult> {
        const refreshed = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            tx,
            `WITH hit AS (
                 SELECT id FROM partner_structure_log
                 WHERE operation = 'populate-sync' AND reason = $1 AND "counterpartyIds" && $2::int[]
                 ORDER BY id FOR UPDATE),
             gone AS (
                 DELETE FROM partner_structure_log
                 WHERE id IN (SELECT id FROM hit) AND id <> (SELECT min(id) FROM hit)),
             upd AS (
                 UPDATE partner_structure_log
                 SET "createdAt" = now(), "updatedAt" = now(), "counterpartyIds" = $2::int[]
                 WHERE id = (SELECT min(id) FROM hit) RETURNING id)
             SELECT id FROM upd`,
            [SYNC_NO_MANAGER, counterpartyIds],
        );
        if (refreshed.length === 0)
            await this.log.record(tx, {
                operation: 'populate-sync',
                reason: SYNC_NO_MANAGER,
                partnerIds: [],
                counterpartyIds,
            });
        return { status: 'not-eligible', reason: 'no-manager' };
    }

    // The scan skips the counterparty for a day, so a huge component cannot starve the others.
    private async tooLarge(ctx: RequestContext, counterpartyId: number): Promise<EnsureResult> {
        await this.log.record(ctx, {
            operation: 'populate-sync',
            reason: SYNC_TOO_LARGE,
            partnerIds: [],
            counterpartyIds: [counterpartyId],
        });
        return { status: 'too-large' };
    }

    // Two partners claim the component: nothing is merged or created, the partners wait for staff.
    private async flag(
        tx: RequestContext,
        partnerIds: number[],
        counterpartyId: number,
    ): Promise<EnsureResult> {
        await this.connection
            .getRepository(tx, Partner)
            .createQueryBuilder('p')
            .setLock('pessimistic_write')
            .where({ id: In(partnerIds) })
            .orderBy('p.id', 'ASC')
            .limit(partnerIds.length)
            .getMany();
        const { affected } = await this.connection
            .getRepository(tx, Partner)
            .update({ id: In(partnerIds), reviewReason: IsNull() }, { reviewReason: SYNC_REVIEW });
        const [known] = await ctxQuery<Array<{ found: number }>>(
            this.connection,
            tx,
            `SELECT 1 AS found FROM partner_structure_log
             WHERE operation = 'populate-sync' AND reason = $1
               AND "counterpartyIds" @> ARRAY[$2::int] AND "partnerIds" && $3::int[] LIMIT 1`,
            [SYNC_REVIEW, counterpartyId, partnerIds],
        );
        const record = !!affected || !known;
        if (record)
            await this.log.record(tx, {
                operation: 'populate-sync',
                reason: SYNC_REVIEW,
                partnerIds,
                counterpartyIds: [counterpartyId],
            });
        return { status: 'review', partnerIds, newlyFlagged: record };
    }
}
