import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService, ReportingHierarchyService } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { getManyBounded } from 'shared';

export const MAX_VISIBLE_CUSTOMERS = 20_000;
const MAX_VISIBLE_MANAGERS = 5_000;

interface AdministratorCustomFields {
    erpId?: string | null;
}

// What the viewer may see, as ERP ids for the analytics service; null means no restriction.
@Injectable()
export class OrderAnalyticsScopeService {
    constructor(
        private readonly counterpartyService: CounterpartyService,
        private readonly accessScopeService: AccessScopeService,
        private readonly connection: TransactionalConnection,
        private readonly hierarchy: ReportingHierarchyService,
    ) {}

    visibleCustomerErpIds(ctx: RequestContext): Promise<string[] | null> {
        return this.counterpartyService.visibleErpIds(ctx, MAX_VISIBLE_CUSTOMERS, true);
    }

    // The ERP id of a customer the viewer may see; null when it is hidden, missing or has none.
    async customerErpIdFor(ctx: RequestContext, counterpartyId: string): Promise<string | null> {
        const counterparty = await this.counterpartyService.findOneVisible(
            ctx,
            counterpartyId,
            true,
        );
        return counterparty?.erpId || null;
    }

    // The ERP id of a manager; whether the viewer may see them is decided with the visible managers.
    async managerErpIdFor(ctx: RequestContext, administratorId: string): Promise<string | null> {
        const administrator = await this.connection
            .getRepository(ctx, Administrator)
            .findOne({ where: { id: administratorId } });
        return (
            (administrator?.customFields as AdministratorCustomFields | undefined)?.erpId || null
        );
    }

    // The viewer, everybody below them in the reporting hierarchy (any depth, whatever department) and granted managers.
    async visibleManagerErpIds(ctx: RequestContext): Promise<string[] | null> {
        const scope = await this.accessScopeService.resolveTeamVisibilityScope(ctx);
        if (scope.kind === 'all') return null;
        const erpIds = new Set<string>();
        const ownId = scope.administratorId == null ? null : String(scope.administratorId);
        if (ownId != null) {
            for (const erpId of (await this.hierarchy.team(ctx, ownId)).erpIds) erpIds.add(erpId);
        }
        const people = [...(ownId == null ? [] : [ownId]), ...(scope.grantedManagerIds ?? [])];
        if (people.length === 0) return [...erpIds];
        const admins = await getManyBounded(
            this.connection
                .getRepository(ctx, Administrator)
                .createQueryBuilder('a')
                .where('a.deletedAt IS NULL')
                .andWhere('a.id IN (:...people)', { people }),
            MAX_VISIBLE_MANAGERS,
        );
        for (const admin of admins) {
            const erpId = (admin.customFields as AdministratorCustomFields).erpId;
            if (erpId) erpIds.add(erpId);
        }
        return [...erpIds];
    }
}
