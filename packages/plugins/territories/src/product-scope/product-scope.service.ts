import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { ctxQuery, findBounded, withAggregateLock } from 'shared';
import type { Repository } from 'typeorm';

import { todayIso } from '../date-rules';
import { ProductScope } from '../entities/product-scope.entity';
import { ProductScopeVersion } from '../entities/product-scope-version.entity';
import { TerritoryRefusalError } from '../territory-errors';
import { cloneScopeRules, isUuid, validateScopeRules } from './product-scope-rules';
import type { ProductScopeRuleInput } from './product-scope-types';

const lockKey = (uuid: string): string => `product-scope:${uuid}`;
const userIdOf = (ctx: RequestContext): number | null =>
    ctx.activeUserId ? Number(ctx.activeUserId) : null;

// Every write to one scope runs under its lock; a version that left draft is never edited again.
@Injectable()
export class ProductScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async create(ctx: RequestContext, name: string): Promise<string> {
        const trimmed = name.trim();
        if (!trimmed) throw new TerritoryRefusalError('productScopeRuleInvalid');
        return this.connection.withTransaction(ctx, async txCtx => {
            const scope = await this.scopes(txCtx).save(
                new ProductScope({
                    number: await this.numbering.next(txCtx, 'product-scope'),
                    name: trimmed,
                    status: 'active',
                    createdByUserId: userIdOf(ctx),
                }),
            );
            await this.versions(txCtx).save(
                new ProductScopeVersion({
                    scopeId: Number(scope.id),
                    version: 1,
                    state: 'draft',
                    rules: [],
                    createdByUserId: userIdOf(ctx),
                }),
            );
            return scope.uuid;
        });
    }

    async saveDraft(
        ctx: RequestContext,
        uuid: string,
        rules: readonly ProductScopeRuleInput[] | null,
        note: string | null,
    ): Promise<string> {
        const clean = rules ? validateScopeRules(rules) : null;
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const scope = await this.activeScope(txCtx, uuid);
            const all = await this.versionsOf(txCtx, scope);
            const draft = all.find(v => v.state === 'draft');
            const text = note?.trim() || null;
            if (draft) {
                if (clean) {
                    await this.versions(txCtx).save(
                        Object.assign(draft, { rules: clean, note: text }),
                    );
                } else if (note != null) {
                    await this.versions(txCtx).save(Object.assign(draft, { note: text }));
                }
                return uuid;
            }
            const base = all
                .filter(v => v.state === 'published' || v.state === 'retired')
                .sort((a, b) => b.version - a.version)[0];
            await this.versions(txCtx).save(
                new ProductScopeVersion({
                    scopeId: Number(scope.id),
                    version: Math.max(0, ...all.map(v => v.version)) + 1,
                    state: 'draft',
                    rules: clean ?? cloneScopeRules(base?.rules ?? []),
                    note: text,
                    createdByUserId: userIdOf(ctx),
                }),
            );
            return uuid;
        });
    }

    async publish(ctx: RequestContext, uuid: string, version: number): Promise<string> {
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const scope = await this.activeScope(txCtx, uuid);
            const all = await this.versionsOf(txCtx, scope);
            const draft = all.find(v => v.state === 'draft');
            if (!draft) throw new TerritoryRefusalError('productScopeNoDraft');
            if (draft.version !== version)
                throw new TerritoryRefusalError('productScopeVersionStale');
            if (!draft.rules.some(rule => !rule.exclude)) {
                throw new TerritoryRefusalError('productScopeRuleInvalid');
            }
            const day = todayIso();
            const current = all.find(v => v.state === 'published');
            if (current) await this.retireRow(txCtx, current, day);
            await this.versions(txCtx).save(
                Object.assign(draft, {
                    state: 'published',
                    validFrom: day,
                    publishedAt: new Date(),
                    publishedByUserId: userIdOf(ctx),
                }),
            );
            return uuid;
        });
    }

    async retire(ctx: RequestContext, uuid: string): Promise<string> {
        return withAggregateLock(this.connection, ctx, lockKey(uuid), async txCtx => {
            const scope = await this.activeScope(txCtx, uuid);
            const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                this.connection,
                txCtx,
                `SELECT count(*)::int AS n FROM territory_product_rule
                 WHERE "productScopeUuid" = $1
                   AND ("validTo" IS NULL OR ("validTo" > $2::date AND "validTo" > "validFrom"))`,
                [uuid, todayIso()],
            );
            if (n > 0) {
                throw new TerritoryRefusalError(
                    'productScopeInUse',
                    `The product scope is used by ${n} territory rule(s): move or close them first`,
                    { count: n },
                );
            }
            const current = (await this.versionsOf(txCtx, scope)).find(
                v => v.state === 'published',
            );
            if (current) await this.retireRow(txCtx, current, todayIso());
            await this.scopes(txCtx).save(Object.assign(scope, { status: 'retired' }));
            return uuid;
        });
    }

    private async retireRow(
        ctx: RequestContext,
        row: ProductScopeVersion,
        day: string,
    ): Promise<void> {
        await this.versions(ctx).save(
            Object.assign(row, {
                state: 'retired',
                validTo: day,
                retiredAt: new Date(),
                retiredByUserId: userIdOf(ctx),
            }),
        );
    }

    private async activeScope(ctx: RequestContext, uuid: string): Promise<ProductScope> {
        const scope = isUuid(uuid) ? await this.scopes(ctx).findOne({ where: { uuid } }) : null;
        if (!scope) throw new TerritoryRefusalError('productScopeNotFound');
        if (scope.status === 'retired') throw new TerritoryRefusalError('productScopeRetired');
        return scope;
    }

    private versionsOf(ctx: RequestContext, scope: ProductScope): Promise<ProductScopeVersion[]> {
        return findBounded(this.versions(ctx), { where: { scopeId: Number(scope.id) } });
    }

    private scopes(ctx: RequestContext): Repository<ProductScope> {
        return this.connection.getRepository(ctx, ProductScope);
    }

    private versions(ctx: RequestContext): Repository<ProductScopeVersion> {
        return this.connection.getRepository(ctx, ProductScopeVersion);
    }
}
