import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import {
    ctxQueryBounded,
    effectiveRangeCte,
    findBounded,
    normalizePaging,
    normalizeRules,
    planRuleChange,
    PRODUCT_PREVIEW_CAP,
    readProductList,
    SqlParams,
    withAggregateLock,
    type ProductListItemDto,
    type ProductRuleInput,
    type ProductRuleRow,
    type StoredRule,
} from 'shared';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetRule } from './entities/sales-slice-set-rule.entity';
import {
    assertRuleDay,
    assertRuleEnds,
    sliceRuleDates,
    type SliceRuleDates,
} from './slice-rule-dates';
import { setLockKey } from './slice-set.service';

export const SLICE_RULE_CEILING = 2_000;

export interface SliceRulePreviewDto {
    effectiveDate: string;
    // Counted up to the cap plus one.
    matchedProducts: number;
    productsCap: number;
}

type ListArgs = { search?: string | null; skip?: number | null; take?: number | null };
type ProductPage = { items: ProductListItemDto[]; totalItems: number };

const today = (): string => new Date().toISOString().slice(0, 10);

// The dated product rules of a product slice set: the shared rule model, nothing materialized.
@Injectable()
export class SliceRuleService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        setId: number,
        includeClosed: boolean,
    ): Promise<SalesSliceSetRule[]> {
        await this.productSet(ctx, setId);
        const day = today();
        return (await this.stored(ctx, setId)).filter(
            rule =>
                includeClosed ||
                rule.validTo === null ||
                (rule.validTo > day && rule.validTo > rule.validFrom),
        );
    }

    async dates(ctx: RequestContext, setId: number): Promise<SliceRuleDates> {
        await this.productSet(ctx, setId);
        return sliceRuleDates(await this.stored(ctx, setId), today());
    }

    async preview(
        ctx: RequestContext,
        setId: number,
        inputs: readonly ProductRuleInput[],
        validFrom?: string | null,
    ): Promise<SliceRulePreviewDto> {
        const { rows, day } = await this.draft(ctx, setId, inputs, validFrom);
        const params = new SqlParams();
        const cte = effectiveRangeCte(rows, day, params);
        const [row] = await ctxQueryBounded<{ products: number }>(
            this.connection,
            ctx,
            `WITH ${cte} SELECT count(*)::int AS products
             FROM (SELECT DISTINCT "productId" FROM eff_range LIMIT ${PRODUCT_PREVIEW_CAP + 1}) a`,
            params.values,
            1,
        );
        return {
            effectiveDate: day,
            matchedProducts: row.products,
            productsCap: PRODUCT_PREVIEW_CAP,
        };
    }

    async previewList(
        ctx: RequestContext,
        setId: number,
        inputs: readonly ProductRuleInput[],
        args: ListArgs & { validFrom?: string | null },
    ): Promise<ProductPage> {
        const paging = normalizePaging(args);
        const { rows, day } = await this.draft(ctx, setId, inputs, args.validFrom);
        return this.page(ctx, rows, day, paging);
    }

    // The products the saved rules match from today on.
    async products(ctx: RequestContext, setId: number, args: ListArgs): Promise<ProductPage> {
        const paging = normalizePaging(args);
        await this.productSet(ctx, setId);
        return this.page(ctx, await this.stored(ctx, setId), today(), paging);
    }

    // Closes the rules that count from the day and opens the given ones; earlier months keep theirs.
    async set(
        ctx: RequestContext,
        setId: number,
        inputs: readonly ProductRuleInput[],
        validFrom?: string | null,
    ): Promise<SalesSliceSetRule[]> {
        const normalized = normalizeRules(inputs, 'The set');
        assertRuleEnds(normalized);
        await this.productSet(ctx, setId);
        return withAggregateLock(this.connection, ctx, setLockKey(setId), async txCtx => {
            const stored = await this.stored(txCtx, setId);
            const dates = sliceRuleDates(stored, today());
            const day = assertRuleDay(validFrom ?? dates.defaultStart, dates);
            const change = planRuleChange(stored.map(toStored), normalized, day);
            const repo = this.connection.getRepository(txCtx, SalesSliceSetRule);
            for (const closed of change.closed) {
                const row = stored.find(rule => Number(rule.id) === closed.id) as SalesSliceSetRule;
                row.validTo = closed.validTo;
                await repo.save(row);
            }
            return repo.save(
                normalized.map(
                    input =>
                        new SalesSliceSetRule({
                            setId,
                            exclude: input.exclude,
                            validFrom: day,
                            validTo: input.validTo ?? null,
                            filter: input.filter,
                        }),
                ),
            );
        });
    }

    private async draft(
        ctx: RequestContext,
        setId: number,
        inputs: readonly ProductRuleInput[],
        validFrom?: string | null,
    ): Promise<{ rows: ProductRuleRow[]; day: string }> {
        await this.productSet(ctx, setId);
        const normalized = normalizeRules(inputs, 'The set');
        assertRuleEnds(normalized);
        const stored = await this.stored(ctx, setId);
        const dates = sliceRuleDates(stored, today());
        const day = assertRuleDay(validFrom ?? dates.defaultStart, dates);
        return { rows: planRuleChange(stored.map(toStored), normalized, day).rows, day };
    }

    private page(
        ctx: RequestContext,
        rules: readonly ProductRuleRow[],
        day: string,
        paging: ReturnType<typeof normalizePaging>,
    ): Promise<ProductPage> {
        const params = new SqlParams();
        const cte = effectiveRangeCte(rules, day, params);
        return readProductList(this.connection, ctx, cte, params, paging, 'eff_range');
    }

    private stored(ctx: RequestContext, setId: number): Promise<SalesSliceSetRule[]> {
        return findBounded(
            this.connection.getRepository(ctx, SalesSliceSetRule),
            { where: { setId }, order: { validFrom: 'ASC', id: 'ASC' } },
            SLICE_RULE_CEILING,
        );
    }

    private async productSet(ctx: RequestContext, setId: number): Promise<void> {
        const set = Number.isInteger(setId)
            ? await this.connection.getRepository(ctx, SalesSliceSet).findOneBy({ id: setId })
            : null;
        if (!set) throw new EntityNotFoundError('SalesSliceSet', String(setId));
        if (set.dimension !== 'product') {
            throw new UserInputError('Only a product set holds product rules');
        }
    }
}

const toStored = (rule: SalesSliceSetRule): StoredRule => ({
    id: Number(rule.id),
    exclude: rule.exclude,
    validFrom: rule.validFrom,
    validTo: rule.validTo,
    filter: rule.filter,
});
