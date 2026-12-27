import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, RequestContext } from '@vendure/core';
import {
    AccessScopeService,
    ReportingHierarchyService,
    TEAM_CEILING,
} from '@mivend/plugin-access-control';
import { QueryTooLargeError } from 'shared';

import { PartnerOwnerLookupService } from './owner/partner-owner-lookup.service';
import { canSeePartner } from './partner-rules';
import { PartnerRefusalError } from './partner-errors';
import type { PartnerScope } from './types';

// A partner is visible along its account owner's reporting chain (owner and all above), never by department; fail closed.
@Injectable()
export class PartnerScopeService {
    constructor(
        private readonly accessScope: AccessScopeService,
        private readonly administrators: AdministratorService,
        private readonly hierarchy: ReportingHierarchyService,
        private readonly owners: PartnerOwnerLookupService,
    ) {}

    async currentAdministratorId(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId);
        return administrator ? String(administrator.id) : null;
    }

    // The team is always loaded: a read inside a mutation (createPartner reads back) must not drop it.
    async resolve(ctx: RequestContext, forWrite = false): Promise<PartnerScope> {
        const scope = await this.accessScope.resolvePartnerScope(ctx);
        if (scope.kind === 'all') return { all: true, administratorIds: [] };
        if (scope.teamTooLarge) throw new QueryTooLargeError(TEAM_CEILING);
        // Empty owners keep every owner-based read closed; only reads that handle `linked` open up.
        if (scope.kind === 'linked') return { all: false, administratorIds: [], linked: !forWrite };
        if (scope.administratorId == null) return { all: false, administratorIds: [] };
        const own = String(scope.administratorId);
        const team =
            scope.kind === 'department'
                ? (scope.teamManagerIds ?? [])
                : (await this.hierarchy.team(ctx, scope.administratorId)).administratorIds;
        return { all: false, administratorIds: [own, ...team.filter(id => id !== own)] };
    }

    async assertWholeCompanyPartners(ctx: RequestContext): Promise<void> {
        if (!(await this.resolve(ctx, true)).all) throw new ForbiddenError();
    }

    async assertWholeCompany(ctx: RequestContext): Promise<void> {
        if (!(await this.resolve(ctx, true)).all) throw new ForbiddenError();
        if ((await this.accessScope.resolveCounterpartyScope(ctx)).kind !== 'all')
            throw new ForbiddenError();
    }

    async assertCanOwn(ctx: RequestContext, responsible: string | null): Promise<void> {
        const scope = await this.resolve(ctx, true);
        if (responsible === null) {
            if (!scope.all) throw new PartnerRefusalError('responsibleOutOfScope');
            return;
        }
        if (!canSeePartner(scope, responsible))
            throw new PartnerRefusalError('responsibleOutOfScope');
    }

    // Partner and link edits touch only counterparties the caller may edit, as on the counterparty card.
    assertCounterpartyWritable(
        ctx: RequestContext,
        counterparty: {
            assignedManagerId: string | null;
            departmentId: string | null;
            branchId: string | null;
        },
    ): Promise<void> {
        return this.accessScope.assertCounterpartyWritable(ctx, counterparty);
    }

    // Creating a partner writes partner rows only, so a subordinate's client is enough, whatever its branch (#467).
    async assertCanCreateFrom(
        ctx: RequestContext,
        counterparty: Parameters<PartnerScopeService['assertCounterpartyWritable']>[1],
    ): Promise<void> {
        const { teamManagerIds } = await this.accessScope.resolveCounterpartyScope(ctx);
        if (teamManagerIds?.includes(String(counterparty.assignedManagerId))) return;
        await this.assertCounterpartyWritable(ctx, counterparty);
    }

    async assertCanWrite(ctx: RequestContext, partner: { id: number | string }): Promise<void> {
        await this.assertCanWriteAll(ctx, [partner]);
    }

    // One scope resolution and one owner read for a whole batch.
    async assertCanWriteAll(
        ctx: RequestContext,
        partners: ReadonlyArray<{ id: number | string }>,
    ): Promise<void> {
        const scope = await this.resolve(ctx, true);
        if (scope.all) return;
        const owners = await this.owners.ownersOf(
            ctx,
            partners.map(p => Number(p.id)),
        );
        if (partners.some(p => !canSeePartner(scope, owners.get(Number(p.id)) ?? null))) {
            throw new ForbiddenError();
        }
    }
}
