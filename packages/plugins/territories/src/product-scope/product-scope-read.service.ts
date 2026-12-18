import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, findBounded, getPageAndCount, type ListFilter, type ListSort } from 'shared';
import { Brackets, In } from 'typeorm';

import { ProductScope } from '../entities/product-scope.entity';
import { ProductScopeVersion } from '../entities/product-scope-version.entity';
import { applyProductScopeFilter, applyProductScopeSort } from './product-scope-list-query';
import { isUuid, resolvedRows, versionAt } from './product-scope-rules';
import type { ResolvedProductScope } from './product-scope-types';

export interface ProductScopeListOptions {
    take?: number | null;
    skip?: number | null;
    search?: string | null;
    filter?: ListFilter;
    sort?: ListSort;
}

export interface ProductScopeView {
    uuid: string;
    number: string;
    name: string;
    status: string;
    createdAt: Date;
    publishedVersion: number | null;
    draftVersion: number | null;
    versions: ProductScopeVersion[];
}

const viewOf = (scope: ProductScope, versions: ProductScopeVersion[]): ProductScopeView => ({
    uuid: scope.uuid,
    number: scope.number,
    name: scope.name,
    status: scope.status,
    createdAt: scope.createdAt,
    publishedVersion: versions.find(v => v.state === 'published')?.version ?? null,
    draftVersion: versions.find(v => v.state === 'draft')?.version ?? null,
    versions: [...versions].sort((a, b) => b.version - a.version),
});

// A shared directory: the right to read territories is the whole gate, there is no owner scope.
@Injectable()
export class ProductScopeReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(
        ctx: RequestContext,
        options: ProductScopeListOptions = {},
    ): Promise<{ items: ProductScopeView[]; totalItems: number }> {
        const qb = this.connection.getRepository(ctx, ProductScope).createQueryBuilder('scope');
        const search = options.search?.trim();
        if (search) {
            const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
            qb.andWhere(
                new Brackets(w =>
                    w
                        .where('"scope"."name" ILIKE :term', { term })
                        .orWhere('"scope"."number" ILIKE :term', { term }),
                ),
            );
        }
        applyProductScopeFilter(qb, options.filter);
        applyProductScopeSort(qb, options.sort);
        const page = await getPageAndCount(qb, clampTake(options.take ?? 20), options.skip);
        const versions = page.items.length
            ? await findBounded(this.connection.getRepository(ctx, ProductScopeVersion), {
                  where: { scopeId: In(page.items.map(s => Number(s.id))) },
              })
            : [];
        return {
            items: page.items.map(scope =>
                viewOf(
                    scope,
                    versions.filter(v => v.scopeId === Number(scope.id)),
                ),
            ),
            totalItems: page.totalItems,
        };
    }

    async byUuid(ctx: RequestContext, uuid: string): Promise<ProductScopeView | null> {
        if (!isUuid(uuid)) return null;
        const scope = await this.connection
            .getRepository(ctx, ProductScope)
            .findOne({ where: { uuid } });
        if (!scope) return null;
        return viewOf(scope, await this.versionsOf(ctx, scope));
    }

    // The rules in force on the day (a retired scope still answers for the days it was published).
    async resolve(
        ctx: RequestContext,
        scopeUuid: string,
        atDate: string,
    ): Promise<ResolvedProductScope | null> {
        if (!isUuid(scopeUuid)) return null;
        const scope = await this.connection
            .getRepository(ctx, ProductScope)
            .findOne({ where: { uuid: scopeUuid } });
        if (!scope) return null;
        const hit = versionAt(await this.versionsOf(ctx, scope), atDate);
        return hit ? resolvedRows(scope.uuid, hit, hit.rules) : null;
    }

    // The rows of one pinned version; a draft or an unknown version never resolves.
    async resolveVersion(
        ctx: RequestContext,
        scopeUuid: string,
        version: number,
    ): Promise<ResolvedProductScope | null> {
        if (!isUuid(scopeUuid)) return null;
        const scope = await this.connection
            .getRepository(ctx, ProductScope)
            .findOne({ where: { uuid: scopeUuid } });
        if (!scope) return null;
        const hit = (await this.versionsOf(ctx, scope)).find(
            v => v.version === version && v.state !== 'draft' && v.validFrom !== null,
        );
        return hit ? resolvedRows(scope.uuid, hit, hit.rules) : null;
    }

    private versionsOf(ctx: RequestContext, scope: ProductScope): Promise<ProductScopeVersion[]> {
        return findBounded(this.connection.getRepository(ctx, ProductScopeVersion), {
            where: { scopeId: Number(scope.id) },
        });
    }
}
