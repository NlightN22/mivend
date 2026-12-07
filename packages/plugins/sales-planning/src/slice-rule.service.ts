import { Injectable } from '@nestjs/common';
import { todayIso } from '@mivend/plugin-territories';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import {
    ctxQueryBounded,
    effectiveRangeCte,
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
    everApplied,
    ruleHistory,
    rulesFrom,
} from 'shared';
import type { Repository } from 'typeorm';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { markSetEdited } from './slice-set-state';
import { SalesSliceSetRule } from './entities/sales-slice-set-rule.entity';
import {
    assertRuleDay,
    assertRuleEnds,
    sliceRuleDates,
    type SliceRuleDates,
} from './slice-rule-dates';
import { setLockKey } from './slice-set.service';

export interface SliceRulePreviewDto {
    effectiveDate: string;
    // Counted up to the cap plus one.
    matchedProducts: number;
    productsCap: number;
}

type ListArgs = { search?: string | null; skip?: number | null; take?: number | null };
type ProductPage = { items: ProductListItemDto[]; totalItems: number };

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
        return includeClosed
            ? ruleHistory(this.repo(ctx), 'setId', setId)
            : rulesFrom(this.repo(ctx), 'setId', setId, todayIso());
    }

    async dates(ctx: RequestContext, setId: number): Promise<SliceRuleDates> {
        await this.productSet(ctx, setId);
        return this.ruleDates(ctx, setId);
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
        const day = todayIso();
        return this.page(ctx, await rulesFrom(this.repo(ctx), 'setId', setId, day), day, paging);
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
            const dates = await this.ruleDates(txCtx, setId);
            const day = assertRuleDay(validFrom ?? dates.defaultStart, dates);
            const stored = await rulesFrom(this.repo(txCtx), 'setId', setId, day);
            const change = planRuleChange(stored.map(toStored), normalized, day);
            const repo = this.repo(txCtx);
            if (change.closed.length > 0 || change.added.length > 0) {
                await markSetEdited(this.connection, txCtx, setId);
            }
            for (const closed of change.closed) {
                const row = stored.find(rule => Number(rule.id) === closed.id) as SalesSliceSetRule;
                row.validTo = closed.validTo;
                await repo.save(row);
            }
            const saved = await repo.save(
                change.added.map(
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
            return [...stored.filter(rule => change.kept.includes(Number(rule.id))), ...saved];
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
        const dates = await this.ruleDates(ctx, setId);
        const day = assertRuleDay(validFrom ?? dates.defaultStart, dates);
        const stored = await rulesFrom(this.repo(ctx), 'setId', setId, day);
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

    private repo(ctx: RequestContext): Repository<SalesSliceSetRule> {
        return this.connection.getRepository(ctx, SalesSliceSetRule);
    }

    private async ruleDates(ctx: RequestContext, setId: number): Promise<SliceRuleDates> {
        return sliceRuleDates(await everApplied(this.repo(ctx), 'setId', setId), todayIso());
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
