import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { Permission } from '@vendure/common/lib/generated-types';
import { RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { CounterpartySearchProvider } from '@mivend/plugin-counterparty';
import { StaffSearchRegistry, type GlobalSearchHit } from '@mivend/plugin-staff-search';

import { PartnerReadService } from './partner-read.service';

export const PARTNER_SEARCH_KIND = 'partner';

@Injectable()
export class PartnerSearchProvider implements OnApplicationBootstrap {
    constructor(
        private readonly registry: StaffSearchRegistry,
        private readonly partners: PartnerReadService,
        private readonly counterpartySearch: CounterpartySearchProvider,
    ) {}

    onApplicationBootstrap(): void {
        const permission = CustomPermission.ReadPartners.Permission as Permission;
        this.counterpartySearch.narrowFor(permission, (ctx, qb) =>
            this.partners.excludeHeldByVisiblePartner(ctx, qb),
        );
        this.registry.register({
            kind: PARTNER_SEARCH_KIND,
            position: 5,
            permissions: [permission],
            search: (ctx, term, limit) => this.search(ctx, term, limit),
        });
    }

    async search(ctx: RequestContext, term: string, limit: number): Promise<GlobalSearchHit[]> {
        const partners = await this.partners.search(ctx, term, limit);
        return partners.map(p => ({
            id: String(p.id),
            number: p.number,
            title: p.name,
            subtitle: p.responsibleName,
            status: p.status,
            counterpartyId: null,
        }));
    }
}
