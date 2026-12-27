import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Permission } from '@vendure/common/lib/generated-types';
import { RequestContext } from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';
import { likeTerm } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';
import { StaffSearchRegistry, type GlobalSearchHit } from '@mivend/plugin-staff-search';

import { CounterpartyService } from './counterparty.service';
import type { Counterparty } from './entities/counterparty.entity';

export const COUNTERPARTY_SEARCH_KIND = 'counterparty';

export type CounterpartyNarrowing = (
    ctx: RequestContext,
    qb: SelectQueryBuilder<Counterparty>,
) => Promise<void>;

// Built on the list's own visible query, so the scope is the list's scope.
@Injectable()
export class CounterpartySearchProvider implements OnApplicationBootstrap {
    private narrowing: { permission: Permission; apply: CounterpartyNarrowing } | null = null;

    constructor(
        private readonly registry: StaffSearchRegistry,
        private readonly counterparties: CounterpartyService,
    ) {}

    onApplicationBootstrap(): void {
        this.registry.register({
            kind: COUNTERPARTY_SEARCH_KIND,
            position: 10,
            permissions: [
                Permission.ReadCustomer,
                CustomPermission.ReadCounterparty.Permission as Permission,
            ],
            search: (ctx, term, limit) => this.search(ctx, term, limit),
        });
    }

    // Lets a plugin above this one narrow the hits of the callers who have its own, better hit.
    narrowFor(permission: Permission, apply: CounterpartyNarrowing): void {
        this.narrowing = { permission, apply };
    }

    async search(ctx: RequestContext, term: string, limit: number): Promise<GlobalSearchHit[]> {
        const qb = await this.counterparties.visibleFilteredQb(ctx, {}, true);
        if (this.narrowing && ctx.userHasPermissions([this.narrowing.permission]))
            await this.narrowing.apply(ctx, qb);
        const rows = await qb
            .andWhere(
                '(c.shortName ILIKE :gsTerm OR c.legalName ILIKE :gsTerm OR c.inn ILIKE :gsTerm)',
                { gsTerm: likeTerm(term) },
            )
            .take(limit)
            .getMany();
        return rows.map(c => ({
            id: String(c.id),
            number: c.inn ?? '',
            title: c.shortName,
            subtitle: c.legalName,
            status: c.isActive ? 'active' : 'inactive',
            counterpartyId: String(c.id),
        }));
    }
}
