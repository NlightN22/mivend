import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';

import { canSeePartner } from './partner-rules';
import { PartnerRefusalError } from './partner-errors';
import type { PartnerScope } from './types';

// Partner visibility follows the owner and the reporting subtree, never the department.
@Injectable()
export class PartnerScopeService {
    constructor(
        private readonly accessScope: AccessScopeService,
        private readonly administrators: AdministratorService,
    ) {}

    async currentAdministratorId(ctx: RequestContext): Promise<string | null> {
        if (!ctx.activeUserId) return null;
        const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId);
        return administrator ? String(administrator.id) : null;
    }

    async resolve(ctx: RequestContext, forWrite = false): Promise<PartnerScope> {
        const scope = await this.accessScope.resolvePartnerScope(ctx, forWrite);
        if (scope.kind === 'all') return { all: true, administratorIds: [] };
        if (scope.administratorId == null) return { all: false, administratorIds: [] };
        const own = String(scope.administratorId);
        const team = scope.kind === 'department' ? (scope.teamManagerIds ?? []) : [];
        return { all: false, administratorIds: [own, ...team.filter(id => id !== own)] };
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

    async assertCanWrite(
        ctx: RequestContext,
        partner: { responsibleAdministratorId: string | null },
    ): Promise<void> {
        const scope = await this.resolve(ctx, true);
        if (!canSeePartner(scope, partner.responsibleAdministratorId)) throw new ForbiddenError();
    }

    // One scope resolution for a whole batch.
    async assertCanWriteAll(
        ctx: RequestContext,
        partners: ReadonlyArray<{ responsibleAdministratorId: string | null }>,
    ): Promise<void> {
        const scope = await this.resolve(ctx, true);
        if (partners.some(p => !canSeePartner(scope, p.responsibleAdministratorId))) {
            throw new ForbiddenError();
        }
    }
}
