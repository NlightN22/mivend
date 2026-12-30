import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Brackets, In, SelectQueryBuilder, WhereExpressionBuilder } from 'typeorm';
import { NumberingService } from '@mivend/plugin-numbering';
import {
    clampSkip,
    clampTake,
    getPageAndCount,
    likeTerm,
    normalizeDocumentNumber,
    withAggregateLock,
    findBounded,
    KEYSET_CEILING,
} from 'shared';
import { DEFAULT_BENEFIT } from './discount-benefit';
import { snapshotCounterparties } from './discount-registry-snapshot';
import { markGrantRequestEntry } from './discount-registry-grant-request';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import type { DiscountRegistryStatus } from './discount-registry-entry.entity';
import {
    EXPIRING_SOON_DAYS,
    REGISTRY_STATUS_SQL,
    applyListFilter,
    applyListSort,
    applyVisibility,
} from './discount-registry-list-query';

import type {
    DiscountRegistryEntryInput,
    DiscountRegistryFilterStatus,
    DiscountRegistryListOptions,
    DiscountRuleForRegistry,
} from './discount-registry.types';

export { EXPIRING_SOON_DAYS };
export type * from './discount-registry.types';

// The only file in the codebase allowed to touch DiscountRegistryEntry directly (see the backend-plugin-rules skill's
// "Pagination" section — read-model/projection tables). Every other file goes through these methods.
@Injectable()
export class DiscountRegistryService {
    constructor(
        private connection: TransactionalConnection,
        private numberingService: NumberingService,
    ) {}

    // Called by DiscountGrantService.requestGrant, right after the ApprovalRequest is created —
    // the registry entry starts its life as 'pending'.
    async createFromRequest(
        ctx: RequestContext,
        input: DiscountRegistryEntryInput,
    ): Promise<DiscountRegistryEntry> {
        const repo = this.connection.getRepository(ctx, DiscountRegistryEntry);
        const entry = repo.create({
            number: input.number ?? (await this.numberingService.next(ctx, 'discount-grant')),
            grantRequestId: input.grantRequestId ? String(input.grantRequestId) : null,
            discountRuleId: null,
            ...(await this.requestFields(ctx, input)),
        });
        return repo.save(entry);
    }

    // The draft saved again or sent: the row follows the request. The caller holds the request lock.
    async updateFromRequest(
        ctx: RequestContext,
        grantRequestId: ID,
        input: DiscountRegistryEntryInput,
    ): Promise<DiscountRegistryEntry> {
        const repo = this.connection.getRepository(ctx, DiscountRegistryEntry);
        const entry = await repo.findOneOrFail({
            where: { grantRequestId: String(grantRequestId) },
        });
        Object.assign(entry, await this.requestFields(ctx, input));
        return repo.save(entry);
    }

    private async requestFields(ctx: RequestContext, input: DiscountRegistryEntryInput) {
        const snapshot = await snapshotCounterparties(this.connection, ctx, input.counterpartyIds);
        return {
            ruleErpId: input.ruleErpId ?? null,
            status: input.status ?? ('pending' as const),
            priceTypeCode: input.priceTypeCode,
            facetCode: input.facetCode,
            facetValueCode: input.facetValueCode,
            percent: input.percent,
            ladder: input.ladder ?? null,
            benefitType: input.benefitType ?? DEFAULT_BENEFIT,
            fixedPrice: input.fixedPrice ?? null,
            currencyCode: input.currencyCode ?? null,
            productIds: input.productIds ?? null,
            template: input.template ?? null,
            validFrom: input.validFrom,
            validTo: input.validTo,
            justification: input.justification,
            counterpartyIds: input.counterpartyIds,
            title: input.title ?? null,
            contractCommitmentId: input.contractCommitmentId ?? null,
            contractNumber: input.contractNumber ?? null,
            commitmentNumber: input.commitmentNumber ?? null,
            commitmentExceptionReason: input.commitmentExceptionReason ?? null,
            commitmentMissAction: input.commitmentMissAction ?? null,
            commitmentLevel: input.commitmentLevel ?? null,
            allowsBelowFloor: input.allowsBelowFloor ?? false,
            fundingOwnPercent: input.fundingOwnPercent ?? null,
            fundingSupplierPercent: input.fundingSupplierPercent ?? null,
            ...snapshot,
            partnerIds: snapshot.partnerIds ?? (input.partnerId ? [String(input.partnerId)] : null),
            initiatorAdministratorId: input.initiator?.administratorId ?? null,
            initiatorName: input.initiator?.name ?? null,
        };
    }

    // No ApprovalRequest exists for ERP-pushed rules, so they go straight to 'materialized'.
    async upsertFromRule(ctx: RequestContext, rule: DiscountRuleForRegistry): Promise<void> {
        await withAggregateLock(
            this.connection,
            ctx,
            `discount-registry-rule:${String(rule.id)}`,
            async txCtx => {
                const repo = this.connection.getRepository(txCtx, DiscountRegistryEntry);
                let entry = await repo.findOne({ where: { discountRuleId: String(rule.id) } });
                if (!entry) {
                    entry = repo.create({
                        number: await this.numberingService.next(txCtx, 'discount-grant'),
                        discountRuleId: String(rule.id),
                    });
                }
                entry.status = 'materialized';
                entry.priceTypeCode = rule.priceTypeCode ?? '';
                entry.facetCode = rule.facetCode;
                entry.facetValueCode = rule.facetValueCode;
                entry.percent = rule.percent;
                entry.validFrom = rule.validFrom;
                entry.validTo = rule.validTo;
                await repo.save(entry);
            },
        );
    }

    // Rejected entries are final; approved ones become 'materialized' and validTo drives their status.
    async markGrantRequestDecided(
        ctx: RequestContext,
        grantRequestId: ID,
        status: Exclude<DiscountRegistryStatus, 'pending'>,
        discountRuleId?: ID,
    ): Promise<void> {
        await markGrantRequestEntry(this.connection, ctx, grantRequestId, status, discountRuleId);
    }

    // Visible only inside the price types the viewer may see, like the list.
    async findVisibleById(
        ctx: RequestContext,
        id: ID,
        allowedPriceTypeCodes: string[],
        viewerAdministratorId: string | null = null,
    ): Promise<DiscountRegistryEntry | null> {
        const entry = await this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .findOne({ where: { id: Number(id) } });
        if (!entry) return null;
        const own =
            viewerAdministratorId !== null &&
            entry.initiatorAdministratorId === viewerAdministratorId;
        const visible =
            own ||
            (entry.status !== 'draft' &&
                entry.priceTypeCode !== null &&
                allowedPriceTypeCodes.includes(entry.priceTypeCode));
        return visible ? entry : null;
    }

    // Idempotent; publishing needs a settled approval, withdrawing never does. Saved through the repository so the journal records it.
    async setPublished(
        ctx: RequestContext,
        id: ID,
        published: boolean,
        allowedPriceTypeCodes: string[],
    ): Promise<DiscountRegistryEntry> {
        return withAggregateLock(
            this.connection,
            ctx,
            `discount-registry-published:${String(id)}`,
            async txCtx => {
                // Row lock: save() would otherwise write stale columns over a concurrent stop.
                await this.connection
                    .getRepository(txCtx, DiscountRegistryEntry)
                    .findOne({ where: { id: Number(id) }, lock: { mode: 'pessimistic_write' } });
                const entry = await this.findVisibleById(txCtx, id, allowedPriceTypeCodes);
                if (!entry) throw new EntityNotFoundError('DiscountRegistryEntry', id);
                if (entry.publishedToClient === published) return entry;
                if (published && entry.status !== 'materialized') {
                    throw new UserInputError(
                        'Special terms can be shown to customers only after the approval is settled',
                    );
                }
                if (published && entry.benefitType === 'markup') {
                    throw new UserInputError('A markup is never shown to customers');
                }
                entry.publishedToClient = published;
                return this.connection.getRepository(txCtx, DiscountRegistryEntry).save(entry);
            },
        );
    }

    // Lets another read model filter and sort on the registry entry (alias `entry`); limit/offset, never take/skip, with this join.
    joinEntry<T extends object>(
        qb: SelectQueryBuilder<T>,
        condition: string,
    ): SelectQueryBuilder<T> {
        return qb.innerJoin(DiscountRegistryEntry, 'entry', condition);
    }

    // Registry id to rule ERP id, for the documents behind the given rules.
    async idsByRuleErpId(ctx: RequestContext, ruleErpIds: string[]): Promise<Map<number, string>> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, DiscountRegistryEntry),
            { where: { ruleErpId: In(ruleErpIds) }, select: { id: true, ruleErpId: true } },
            KEYSET_CEILING,
        );
        return new Map(rows.map(r => [Number(r.id), r.ruleErpId as string]));
    }

    async findEntriesByIds(
        ctx: RequestContext,
        ids: number[],
    ): Promise<Map<number, DiscountRegistryEntry>> {
        if (ids.length === 0) return new Map();
        const entries = await this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .findBy({ id: In(ids) });
        return new Map(entries.map(e => [Number(e.id), e]));
    }

    async findAllPaginated(
        ctx: RequestContext,
        options: DiscountRegistryListOptions = {},
    ): Promise<PaginatedList<DiscountRegistryEntry>> {
        const take = clampTake(options.take);
        const qb = this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .createQueryBuilder('entry');

        applyVisibility(qb, options.allowedPriceTypeCodes, options.viewerAdministratorId);
        if (options.priceTypeCode) {
            qb.andWhere('entry.priceTypeCode = :priceTypeCode', {
                priceTypeCode: options.priceTypeCode,
            });
        }
        if (options.counterpartyId) {
            qb.andWhere(
                `("entry"."counterpartyIds" IS NULL OR "entry"."counterpartyIds" = '[]'
                    OR CAST("entry"."counterpartyIds" AS jsonb) @> jsonb_build_array(CAST(:counterpartyId AS text)))`,
                { counterpartyId: String(options.counterpartyId) },
            );
        }
        if (options.status) {
            qb.andWhere(`${REGISTRY_STATUS_SQL} = :statusView`, { statusView: options.status });
        }
        if (options.search) {
            const term = likeTerm(options.search);
            qb.andWhere(
                new Brackets((bqb: WhereExpressionBuilder) => {
                    bqb.where('entry.number ILIKE :numberTerm', {
                        numberTerm: likeTerm(normalizeDocumentNumber(options.search as string)),
                    })
                        .orWhere('entry.priceTypeCode ILIKE :term', { term })
                        .orWhere('entry.facetValueCode ILIKE :term', { term })
                        .orWhere('entry.facetCode ILIKE :term', { term })
                        .orWhere('entry.title ILIKE :term', { term });
                    if (!options.counterpartyId && !options.hideClientNames) {
                        bqb.orWhere('entry.customerNamesForSearch ILIKE :term', { term });
                    }
                }),
            );
        }
        applyListFilter(qb, options.filter);
        await options.narrow?.(qb);

        return getPageAndCount(qb, take, clampSkip(options.skip), q =>
            applyListSort(q, options.sort),
        );
    }

    // Counts only — powers the /discounts KPI cards without fetching rows.
    async countByStatus(
        ctx: RequestContext,
        status: DiscountRegistryFilterStatus,
    ): Promise<number> {
        const { totalItems } = await this.findAllPaginated(ctx, { take: 0, status });
        return totalItems;
    }
}
