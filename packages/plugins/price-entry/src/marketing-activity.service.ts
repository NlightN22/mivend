import { Injectable } from '@nestjs/common';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    EntityNotFoundError,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Brackets, SelectQueryBuilder } from 'typeorm';
import { NumberingService } from '@mivend/plugin-numbering';
import { clampSkip, clampTake, likeTerm, normalizeDocumentNumber, withAggregateLock } from 'shared';

import { DiscountRegistryService } from './discount-registry.service';
import { REGISTRY_STATUS_SQL } from './discount-registry-list-query';
import { DiscountGrantWorkRequestService } from './discount-grant-work-request.service';
import { DocumentTemplateService } from './document-template.service';
import { DocumentScopePort } from './document-scope.port';
import { MarketingActivity } from './marketing-activity.entity';
import { applyListFilter, applyListSort } from './marketing-activity-list-query';
import type {
    CreateMarketingActivityInput,
    MarketingActivityListOptions,
    MarketingActivityView,
} from './marketing-activity.types';
import {
    validateBudget,
    validateTargetSales,
    validateGoal,
    validateMechanic,
    validateTitle,
} from './marketing-activity-validate';
import { toMarketingActivityView } from './marketing-activity-view';
import { mechanicsOf } from './marketing-mechanics';
import { validateQuantityMechanic } from './quantity-mechanic';

const ENTRY_JOIN = '"entry"."id" = "activity"."registryEntryId"';

@Injectable()
export class MarketingActivityService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly grantRequests: DiscountGrantWorkRequestService,
        private readonly registry: DiscountRegistryService,
        private readonly templates: DocumentTemplateService,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    // The grant request, its registry entry, the outbox row and the activity commit together; a refusal stores nothing.
    async create(
        ctx: RequestContext,
        requested: CreateMarketingActivityInput,
    ): Promise<MarketingActivityView> {
        const input = await this.templates.apply(
            ctx,
            'marketing-activity',
            {
                ...requested,
                benefitType: requested.gift
                    ? 'gift'
                    : requested.bundle
                      ? 'bundle'
                      : requested.ladder
                        ? 'ladder'
                        : requested.fixedPrice != null
                          ? 'fixed-price'
                          : null,
            },
            'submit',
            !!requested.applicability,
        );
        const fixed = input.fixedPrice != null;
        if (fixed && (input.percent != null || input.ladder || input.gift || input.bundle)) {
            throw new UserInputError(
                'Give exactly one of percent, steps, gift, bundle and fixed price',
            );
        }
        const quantity = validateQuantityMechanic(input);
        const { percent, ladder } =
            quantity || fixed
                ? { percent: quantity?.percent ?? 0, ladder: null }
                : validateMechanic(input.percent, input.ladder);
        const hasProducts = fixed && !!input.productIds?.length;
        if (!quantity && !hasProducts && !(input.facetCode && input.facetValueCode)) {
            throw new UserInputError('A product group is required');
        }
        const title = validateTitle(input.title);
        const goal = validateGoal(input.goal);
        const budget = validateBudget(input.budget);
        const targetSales = validateTargetSales(input.targetSales);
        const counterpartyIds = [...new Set((input.counterpartyIds ?? []).map(String))];
        const partnerId = input.partnerId ? String(input.partnerId) : null;
        await this.grantRequests.assertParties(ctx, counterpartyIds, partnerId, true);
        const { request, entry } = await this.grantRequests.fileRequest(
            ctx,
            {
                priceTypeCode: input.priceTypeCode,
                facetCode: input.facetCode,
                facetValueCode: input.facetValueCode,
                percent,
                ladder,
                gift: input.gift ?? null,
                bundle: input.bundle ?? null,
                benefitType: fixed ? 'fixed-price' : quantity?.kind,
                ...(fixed && {
                    fixedPrice: input.fixedPrice,
                    currencyCode: ctx.channel.defaultCurrencyCode,
                    productIds: hasProducts ? input.productIds!.map(String) : null,
                }),
                validFrom: input.periodFrom,
                validTo: input.periodTo,
                justification: input.justification,
                title,
                partnerId,
                template: input.template,
                contractCommitmentId: input.contractCommitmentId
                    ? String(input.contractCommitmentId)
                    : null,
                commitmentExceptionReason: input.commitmentExceptionReason ?? null,
            },
            counterpartyIds,
            true,
        );
        const activity = await this.connection.getRepository(ctx, MarketingActivity).save(
            new MarketingActivity({
                number: await this.numbering.next(ctx, 'marketing-activity'),
                title,
                goal,
                budget,
                targetSales,
                kind: fixed ? 'fixed-price' : (quantity?.kind ?? (ladder ? 'ladder' : 'discount')),
                mechanics: mechanicsOf(input.gift, input.bundle, ladder),
                periodFrom: new Date(input.periodFrom),
                periodTo: new Date(input.periodTo),
                scope: counterpartyIds.length ? 'customers' : 'all',
                grantRequestId: String(request.id),
                registryEntryId: Number(entry.id),
                createdBy: request.initiatorErpId,
                publishedToClient: false,
            }),
        );
        // Same transaction: nothing can price the activity before its scope exists.
        if (input.applicability) {
            await this.scopes.attach(
                ctx,
                { ownerType: 'marketing-activity', ownerUuid: activity.uuid },
                input.applicability,
            );
        }
        activity.registryEntry = entry;
        return toMarketingActivityView(activity, new Date());
    }

    async findOne(
        ctx: RequestContext,
        id: ID,
        allowedPriceTypeCodes: string[],
    ): Promise<MarketingActivityView | null> {
        const numericId = Number(id);
        if (!Number.isSafeInteger(numericId)) return null;
        const qb = this.baseQuery(ctx, allowedPriceTypeCodes).andWhere('"activity"."id" = :id', {
            id: numericId,
        });
        const [activity] = await this.withEntries(ctx, await qb.limit(1).getMany());
        return activity ? toMarketingActivityView(activity, new Date()) : null;
    }

    async findAllPaginated(
        ctx: RequestContext,
        options: MarketingActivityListOptions,
        allowedPriceTypeCodes: string[],
        narrow?: (qb: SelectQueryBuilder<MarketingActivity>) => Promise<void>,
    ): Promise<PaginatedList<MarketingActivityView>> {
        const qb = this.baseQuery(ctx, allowedPriceTypeCodes);
        if (options.status) {
            qb.andWhere(`${REGISTRY_STATUS_SQL} = :statusView`, { statusView: options.status });
        }
        if (options.search) {
            const term = likeTerm(options.search);
            qb.andWhere(
                new Brackets(b => {
                    b.where('"activity"."number" ILIKE :numberTerm', {
                        numberTerm: likeTerm(normalizeDocumentNumber(options.search as string)),
                    })
                        .orWhere('"activity"."title" ILIKE :term', { term })
                        .orWhere('"entry"."facetValueCode" ILIKE :term', { term });
                }),
            );
        }
        applyListFilter(qb, options.filter);
        await narrow?.(qb);
        const now = new Date();
        const totalItems = await qb.getCount();
        const take = clampTake(options.take);
        if (take === 0) return { items: [], totalItems };
        applyListSort(qb, options.sort);
        const rows = await qb.limit(take).offset(clampSkip(options.skip)).getMany();
        const items = await this.withEntries(ctx, rows);
        return { items: items.map(a => toMarketingActivityView(a, now)), totalItems };
    }

    // Idempotent; publishing needs a settled approval, withdrawing never does. Saved through the repository so the journal records it.
    async setPublished(
        ctx: RequestContext,
        id: ID,
        published: boolean,
        allowedPriceTypeCodes: string[],
    ): Promise<MarketingActivityView> {
        return withAggregateLock(
            this.connection,
            ctx,
            `marketing-activity-published:${String(id)}`,
            async txCtx => {
                const numericId = Number(id);
                const qb = this.baseQuery(txCtx, allowedPriceTypeCodes).andWhere(
                    '"activity"."id" = :id',
                    { id: Number.isSafeInteger(numericId) ? numericId : 0 },
                );
                const [activity] = await this.withEntries(txCtx, await qb.limit(1).getMany());
                if (!activity) throw new EntityNotFoundError('MarketingActivity', id);
                if (activity.publishedToClient !== published) {
                    if (published && activity.registryEntry?.status !== 'materialized') {
                        throw new UserInputError(
                            'A marketing activity can be shown to customers only after the approval is settled',
                        );
                    }
                    activity.publishedToClient = published;
                    await this.connection.getRepository(txCtx, MarketingActivity).save(activity);
                }
                return toMarketingActivityView(activity, new Date());
            },
        );
    }

    private async withEntries(
        ctx: RequestContext,
        rows: MarketingActivity[],
    ): Promise<MarketingActivity[]> {
        const entries = await this.registry.findEntriesByIds(
            ctx,
            rows.map(r => r.registryEntryId),
        );
        for (const row of rows) row.registryEntry = entries.get(row.registryEntryId);
        return rows;
    }

    private baseQuery(
        ctx: RequestContext,
        allowedPriceTypeCodes: string[],
    ): SelectQueryBuilder<MarketingActivity> {
        const qb = this.connection
            .getRepository(ctx, MarketingActivity)
            .createQueryBuilder('activity');
        return this.registry
            .joinEntry(qb, ENTRY_JOIN)
            .where('"entry"."priceTypeCode" IN (:...allowedPriceTypeCodes)', {
                allowedPriceTypeCodes: allowedPriceTypeCodes.length ? allowedPriceTypeCodes : [''],
            });
    }
}
