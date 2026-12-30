import { Inject, Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    CustomerService,
    EventBus,
    ForbiddenError,
    Logger,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';
import { CustomerPricingService } from '@mivend/plugin-customer-pricing';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    clampSkip,
    clampTake,
    withAggregateLock,
    ctxQuery,
    getManyBounded,
    getRawManyBounded,
    partnerOwnerSql,
} from 'shared';

import { PortalPartnerGate } from './portal-partner.gate';
import { notActingProfileSql } from './acting-profile';
import { getInnStatus, InnStatus, withInnBindingGuard } from './counterparty-inn-guard';
import { applyCounterpartyListFilter, CounterpartyListFilter } from './counterparty-list-filter';
import { CounterpartyCreditFactsChangedEvent } from './counterparty-credit-facts-changed.event';
import { CounterpartyCreatedEvent } from './counterparty-created.event';
import { Counterparty } from './entities/counterparty.entity';
import { selectHighUsage, summarizeCounterparties } from './counterparty-credit-queries';
import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import { applyCounterpartySort } from './counterparty-sort';
import { assertCreditListAccess } from './counterparty-credit-gate';
import {
    applyCounterpartyFilterParameter,
    type CounterpartyFilterParameter,
} from './counterparty-list-query';
import { CounterpartySortParameter, CounterpartyUpsertPayload, loggerCtx } from './types';

@Injectable()
export class CounterpartyService {
    constructor(
        private connection: TransactionalConnection,
        private customerService: CustomerService,
        private customerPricingService: CustomerPricingService,
        private accessScopeService: AccessScopeService,
        private eventBus: EventBus,
    ) {}

    // Property injection keeps the many hand-built constructor calls in tests unchanged.
    @Inject(PortalPartnerGate) private readonly partnerGate!: PortalPartnerGate;

    // Find-then-write per erpId runs under an advisory lock so parallel inbox events cannot both insert.
    async upsert(ctx: RequestContext, payload: CounterpartyUpsertPayload): Promise<Counterparty> {
        return withAggregateLock(
            this.connection,
            ctx,
            `counterparty:${payload.erpId}`,
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, Counterparty);
                const record = await repo.findOne({ where: { erpId: payload.erpId } });
                let saved: Counterparty;
                if (record) {
                    await repo.update(record.id, payload);
                    saved = Object.assign(record, payload);
                } else {
                    saved = await repo.save(repo.create(payload));
                    this.publishCreated(txCtx, saved);
                }
                Logger.verbose(`Upserted counterparty erpId=${payload.erpId}`, loggerCtx);
                return saved;
            },
        );
    }

    private publishCreated(ctx: RequestContext, counterparty: Counterparty): void {
        this.eventBus.publish(
            new CounterpartyCreatedEvent(ctx, String(counterparty.id), counterparty.erpId),
        );
    }

    // Backfill for rows left managerless at event time; skips assigned rows so a manual reassignment survives.
    async backfillAssignedManager(
        ctx: RequestContext,
        managerErpId: string,
        administratorId: ID,
    ): Promise<number> {
        const repo = this.connection.getRepository(ctx, Counterparty);
        const result = await repo
            .createQueryBuilder()
            .update(Counterparty)
            .set({ assignedManagerId: String(administratorId) })
            .where('managerErpId = :managerErpId', { managerErpId })
            .andWhere('assignedManagerId IS NULL')
            .execute();
        const affected = result.affected ?? 0;
        if (affected > 0) {
            Logger.verbose(
                `Backfilled assignedManagerId=${String(administratorId)} for ${affected} counterparty row(s) waiting on managerErpId=${managerErpId}`,
                loggerCtx,
            );
        }
        return affected;
    }

    // No-op when no row exists: a balance alone cannot create a counterparty (no name)
    async updateCreditBalance(
        ctx: RequestContext,
        erpId: string,
        creditBalance: number,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, Counterparty);
        const result = await repo.update({ erpId }, { creditBalance });
        if (!result.affected) {
            Logger.verbose(
                `counterparty creditBalance for erpId=${erpId}: no existing row, skipping`,
                loggerCtx,
            );
            return;
        }
        this.eventBus.publish(new CounterpartyCreditFactsChangedEvent(ctx, erpId));
        Logger.verbose(`Updated creditBalance for erpId=${erpId}`, loggerCtx);
    }

    async deactivate(ctx: RequestContext, erpId: string): Promise<void> {
        const repo = this.connection.getRepository(ctx, Counterparty);
        await repo.update({ erpId }, { isActive: false });
        Logger.verbose(`Deactivated counterparty erpId=${erpId}`, loggerCtx);
    }

    async updateCredit(
        ctx: RequestContext,
        erpId: string,
        creditLimit: number,
        creditBalance: number,
    ): Promise<void> {
        const repo = this.connection.getRepository(ctx, Counterparty);
        await repo.update({ erpId }, { creditLimit, creditBalance });
        this.eventBus.publish(new CounterpartyCreditFactsChangedEvent(ctx, erpId));
        Logger.verbose(`Updated credit for erpId=${erpId}`, loggerCtx);
    }

    async findByErpId(ctx: RequestContext, erpId: string): Promise<Counterparty | null> {
        return this.connection.getRepository(ctx, Counterparty).findOne({ where: { erpId } });
    }

    /** @deprecated Throws QueryTooLargeError above the ceiling; use visibleIdsSql() or findVisiblePage(). */
    async findVisible(ctx: RequestContext, ceiling?: number): Promise<Counterparty[]> {
        const qb = await this.applyVisibilityScope(ctx, this.baseVisibleQb(ctx));
        return getManyBounded(qb, ceiling);
    }

    // Paginated variant for direct display; findVisible() is unbounded, wrong for scope 'all'
    async findVisiblePage(
        ctx: RequestContext,
        options: CounterpartyListFilter & {
            take?: number;
            skip?: number;
            filter?: CounterpartyFilterParameter;
            sort?: CounterpartySortParameter;
        } = {},
    ): Promise<PaginatedList<Counterparty>> {
        assertCreditListAccess(ctx, options.filter, options.sort);
        const qb = await this.visibleFilteredQb(ctx, options, true);
        applyCounterpartyFilterParameter(qb, options.filter);
        applyCounterpartySort(qb, options.sort);
        const totalItems = await qb.getCount();
        const take = clampTake(options.take);
        if (take === 0) return { items: [], totalItems };
        const items = await qb.take(take).skip(clampSkip(options.skip)).getMany();
        return { items, totalItems };
    }

    // withTeam: a read (list, card, picker) or a hierarchy-scoped write (territory membership) also sees the team's customers (#467); a write lookup never passes it.
    async visibleFilteredQb(
        ctx: RequestContext,
        filter: CounterpartyListFilter,
        withTeam = false,
    ): Promise<SelectQueryBuilder<Counterparty>> {
        const qb = await this.applyVisibilityScope(ctx, this.baseVisibleQb(ctx), withTeam);
        if (filter.myTeam) {
            const team = await this.accessScopeService.myTeamAdministratorIds(ctx);
            qb.andWhere(team.length > 0 ? 'c."assignedManagerId" = ANY(:myTeamIds)' : 'false', {
                myTeamIds: team,
            });
        }
        return applyCounterpartyListFilter(qb, filter);
    }

    // The caller's visible erpIds as SQL for another plugin's own filter; null for scope 'all'.
    async visibleErpIdsSql(
        ctx: RequestContext,
        withTeam = false,
    ): Promise<{ sql: string; params: Record<string, unknown> } | null> {
        if ((await this.accessScopeService.resolveCounterpartyScope(ctx)).kind === 'all')
            return null;
        const qb = (await this.visibleFilteredQb(ctx, {}, withTeam)).select('c.erpId').orderBy();
        return { sql: qb.getQuery(), params: qb.getParameters() };
    }

    // The caller's visible erpIds as a list for an external service; null for scope 'all', QueryTooLargeError over the ceiling.
    async visibleErpIds(
        ctx: RequestContext,
        ceiling: number,
        withTeam = false,
    ): Promise<string[] | null> {
        if ((await this.accessScopeService.resolveCounterpartyScope(ctx)).kind === 'all')
            return null;
        const qb = (await this.visibleFilteredQb(ctx, {}, withTeam))
            .select('c.erpId', 'erpId')
            .orderBy('c.erpId', 'ASC');
        return (await getRawManyBounded<{ erpId: string }>(qb, ceiling)).map(r => r.erpId);
    }

    // The caller's visible ids (as text, matching varchar foreign keys) as a subquery; null for scope 'all'.
    async visibleIdsSql(
        ctx: RequestContext,
        withTeam = false,
    ): Promise<{ sql: string; params: Record<string, unknown> } | null> {
        if ((await this.accessScopeService.resolveCounterpartyScope(ctx)).kind === 'all')
            return null;
        const qb = (await this.visibleFilteredQb(ctx, {}, withTeam))
            .select('CAST(c.id AS text)')
            .orderBy();
        return { sql: qb.getQuery(), params: qb.getParameters() };
    }

    // The asked ids (numeric text) that the caller may see, in one query; hidden and unknown ids are absent.
    async visibleIdsAmong(
        ctx: RequestContext,
        ids: readonly string[],
        withTeam = false,
    ): Promise<string[]> {
        const numeric = ids.filter(id => /^[1-9]\d{0,8}$/.test(id)).map(Number);
        if (numeric.length === 0) return [];
        const qb = (await this.visibleFilteredQb(ctx, {}, withTeam))
            .select('CAST(c.id AS text)', 'id')
            .orderBy()
            .andWhere('c.id IN (:...askedIds)', { askedIds: numeric });
        return (await getRawManyBounded<{ id: string }>(qb, numeric.length)).map(r => r.id);
    }

    // Returns null, not ForbiddenError, for out-of-scope ids: don't leak that the id exists
    async findOneVisible(
        ctx: RequestContext,
        id: ID,
        withTeam = false,
    ): Promise<Counterparty | null> {
        let qb = this.baseVisibleQb(ctx).andWhere('c.id = :id', { id: String(id) });
        qb = await this.applyVisibilityScope(ctx, qb, withTeam);
        return qb.getOne();
    }

    // KPIs are SQL aggregates over the scoped set, never load-all-and-reduce in JS.
    async getSummary(ctx: RequestContext): Promise<{
        totalCount: number;
        activeCount: number;
        totalCreditBalance: number;
        highUsageCount: number;
    }> {
        let qb = this.baseVisibleQb(ctx);
        qb = await this.applyVisibilityScope(ctx, qb, true);
        return summarizeCounterparties(qb);
    }

    // Dashboard "Unassigned clients" KPI: a real COUNT scoped by the caller's visibility
    async countUnassigned(ctx: RequestContext): Promise<number> {
        let qb = this.baseVisibleQb(ctx);
        qb = await this.applyVisibilityScope(ctx, qb, true);
        return qb.orderBy().andWhere('c.assignedManagerId IS NULL').getCount();
    }

    // Explicit LIMIT top-N, never fetch-everything-then-slice
    async findHighUsage(ctx: RequestContext, limit: number): Promise<Counterparty[]> {
        let qb = this.baseVisibleQb(ctx);
        qb = await this.applyVisibilityScope(ctx, qb, true);
        return selectHighUsage(qb, limit);
    }

    private baseVisibleQb(ctx: RequestContext): SelectQueryBuilder<Counterparty> {
        return this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .orderBy('c.shortName', 'ASC')
            .addOrderBy('c.id', 'ASC');
    }

    private applyVisibilityScope(
        ctx: RequestContext,
        qb: SelectQueryBuilder<Counterparty>,
        withTeam = false,
    ): Promise<SelectQueryBuilder<Counterparty>> {
        return applyCounterpartyVisibilityScope(this.accessScopeService, ctx, qb, withTeam);
    }

    // A write-side door for a partner's owner (or a superior in the hierarchy): the counterparty is linked today to a partner they own.
    async assertWritableOrOfOwnedPartner(
        ctx: RequestContext,
        counterparty: Counterparty,
    ): Promise<void> {
        try {
            await this.accessScopeService.assertCounterpartyWritable(ctx, counterparty);
            return;
        } catch (error) {
            if (!(error instanceof ForbiddenError)) throw error;
        }
        const team = await this.accessScopeService.myTeamAdministratorIds(ctx);
        const rows =
            team.length === 0
                ? []
                : await ctxQuery<unknown[]>(
                      this.connection,
                      ctx,
                      `SELECT 1 FROM partner_counterparty pco
                       WHERE pco."counterpartyId" = $1
                         AND pco."validFrom" <= CURRENT_DATE AND (pco."validTo" IS NULL OR pco."validTo" >= CURRENT_DATE)
                         AND ${partnerOwnerSql('pco."partnerId"')}::text = ANY($2) LIMIT 1`,
                      [counterparty.id, team],
                  );
        if (rows.length === 0) throw new ForbiddenError();
    }

    async getById(ctx: RequestContext, counterpartyId: ID): Promise<Counterparty | null> {
        const result = await ctxQuery<Counterparty[]>(
            this.connection,
            ctx,
            `SELECT c.* FROM counterparty c WHERE c.id::text = $1`,
            [String(counterpartyId)],
        );
        return result[0] ?? null;
    }

    async getForCustomer(ctx: RequestContext, customerId: ID): Promise<Counterparty | null> {
        const result = await ctxQuery<Counterparty[]>(
            this.connection,
            ctx,
            `SELECT c.* FROM counterparty c
             INNER JOIN customer cu ON cu."customFieldsCounterpartyid"::text = c.id::text
             WHERE cu.id = $1`,
            [customerId],
        );
        return result[0] ?? null;
    }

    // Read-only: shows an existing link only; creating it is the separate activation mutation
    async getLinkedCustomerId(ctx: RequestContext, counterpartyId: ID): Promise<ID | null> {
        const result = await ctxQuery<Array<{ id: ID }>>(
            this.connection,
            ctx,
            `SELECT cu.id AS id FROM customer cu
             WHERE cu."customFieldsCounterpartyid"::text = $1 AND cu."deletedAt" IS NULL
               AND ${notActingProfileSql('cu')}
             ORDER BY cu.id LIMIT 1`,
            [String(counterpartyId)],
        );
        return result[0]?.id ?? null;
    }

    getInnStatus(ctx: RequestContext, counterparty: Counterparty): Promise<InnStatus> {
        return getInnStatus(this.connection, ctx, counterparty);
    }

    async setCustomerCounterparty(
        ctx: RequestContext,
        customerId: ID,
        erpId: string,
    ): Promise<void> {
        const counterparty = await this.findByErpId(ctx, erpId);
        if (!counterparty) throw new UserInputError(`Counterparty not found: erpId=${erpId}`);
        const bind = async (txCtx: RequestContext): Promise<void> => {
            await this.customerService.update(txCtx, {
                id: customerId,
                customFields: { counterpartyId: counterparty.id } as Record<string, unknown>,
            });
            await this.assignPriceType(txCtx, customerId, counterparty.priceType);
        };
        const rows = await ctxQuery<{ id: string }[]>(
            this.connection,
            ctx,
            `SELECT id::text AS id FROM customer
             WHERE id::text = $1 AND "customFieldsCounterpartyid"::text = $2`,
            [String(customerId), String(counterparty.id)],
        );
        if (rows.length > 0) return this.connection.withTransaction(ctx, bind);
        await this.connection.withTransaction(ctx, async txCtx => {
            await this.partnerGate.assertHasPartner(txCtx, counterparty.id);
            await withInnBindingGuard(this.connection, txCtx, counterparty, bind);
        });
    }

    async setCustomerRole(ctx: RequestContext, customerId: ID, role: string): Promise<void> {
        await this.customerService.update(ctx, {
            id: customerId,
            customFields: { portalRole: role } as Record<string, unknown>,
        });
    }

    private async assignPriceType(
        ctx: RequestContext,
        customerId: ID,
        priceType: string,
    ): Promise<void> {
        await this.customerPricingService.assignCustomerPriceTypeByCode(ctx, customerId, priceType);
        Logger.verbose(`Assigned customer ${customerId} to price type "${priceType}"`, loggerCtx);
    }
}
