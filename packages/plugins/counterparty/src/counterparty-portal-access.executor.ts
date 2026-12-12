import { Injectable, OnModuleInit } from '@nestjs/common';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';
import {
    BulkExecutorRegistry,
    type BulkExecutor,
    type BulkParameters,
    type BulkRecordVerdict,
    type BulkUndoPlan,
} from '@mivend/plugin-bulk-operations';

import { Counterparty } from './entities/counterparty.entity';
import { findLinkedInnDuplicate, normalizeInn } from './counterparty-inn-guard';
import { parseCounterpartyMatching, resolveCounterpartyIds } from './counterparty-bulk-matching';
import { ContactPointService } from './contact-point.service';
import { CounterpartyService } from './counterparty.service';
import { PortalPartnerGate } from './portal-partner.gate';
import {
    findCounterpartyTarget,
    isCounterpartyWritable,
    visibleCounterpartyTargets,
} from './counterparty-bulk-targets';
import {
    CounterpartyPortalAccessService,
    PortalAccessPreconditionError,
    type PortalAccessAction,
} from './counterparty-portal-access.service';

export const PORTAL_ACCESS_OPERATION = 'counterparty-portal-access';

const skip = (code: string, message: string, label: string | null): BulkRecordVerdict => ({
    outcome: 'skipped',
    reasonCode: code,
    message,
    label,
});
const applied = (label: string | null): BulkRecordVerdict => ({
    outcome: 'applied',
    reasonCode: null,
    message: null,
    label,
});

// Grant or revoke customer portal access for many counterparties, one record at a time.
@Injectable()
export class CounterpartyPortalAccessExecutor implements BulkExecutor, OnModuleInit {
    readonly type = PORTAL_ACCESS_OPERATION;
    readonly title = 'Activate portal access';
    readonly description =
        'Grant or revoke customer portal access for many counterparties at once.';
    readonly area = 'customers';
    readonly permission = CustomPermission.ManageCounterpartyPortalAccess.Permission;

    constructor(
        private registry: BulkExecutorRegistry,
        private connection: TransactionalConnection,
        private accessScope: AccessScopeService,
        private portalAccess: CounterpartyPortalAccessService,
        private counterparties: CounterpartyService,
        private contactPoints: ContactPointService,
        private partnerGate: PortalPartnerGate,
    ) {}

    onModuleInit(): void {
        this.registry.register(this);
    }

    validate(parameters: BulkParameters): BulkParameters {
        const action = parameters.action;
        if (action !== 'activate' && action !== 'deactivate') {
            throw new UserInputError(`Invalid portal access action: ${String(action)}`);
        }
        return { action };
    }

    // A revoke cannot be reversed: the customer is soft-deleted and a re-grant would create a new account.
    undoPlan(parameters: BulkParameters): BulkUndoPlan | null {
        return parameters.action === 'activate'
            ? { type: this.type, parameters: { action: 'deactivate' } }
            : null;
    }

    resolveMatching(
        ctx: RequestContext,
        matching: Record<string, unknown>,
        limit: number,
    ): Promise<string[]> {
        return resolveCounterpartyIds(
            this.counterparties,
            ctx,
            parseCounterpartyMatching(matching),
            limit,
        );
    }

    async inspect(
        ctx: RequestContext,
        targetId: string,
        parameters: BulkParameters,
    ): Promise<BulkRecordVerdict> {
        const counterparty = await this.find(ctx, targetId);
        if (!counterparty) return skip('not_found', 'Counterparty not found', null);
        if (!(await this.writable(ctx, counterparty))) {
            return skip('out_of_scope', 'Outside your scope', null);
        }
        const label = counterparty.shortName;
        const linked = await this.portalAccess.linkedCustomerId(ctx, counterparty.id);
        if ((parameters.action as PortalAccessAction) === 'deactivate') {
            return linked
                ? applied(label)
                : skip('no_portal_access', 'No portal access to revoke', label);
        }
        // Same order as the service's checks, so the review and the run give the same reason.
        if (!counterparty.isActive) return skip('inactive', 'Inactive in the ERP', label);
        const chosen = (await this.contactPoints.chosenContacts(ctx, [counterparty.id])).get(
            String(counterparty.id),
        );
        if (!chosen?.phone || !chosen.email) {
            return skip('no_contact', 'Phone or e-mail is missing', label);
        }
        if (linked) return skip('already_active', 'Portal access already granted', label);
        if (!(await this.partnerGate.hasPartner(ctx, counterparty.id))) {
            return skip('no_partner', 'The counterparty has no current partner', label);
        }
        const inn = normalizeInn(counterparty.inn);
        if (!inn) return skip('no_inn', 'INN is missing in the ERP', label);
        const twin = await findLinkedInnDuplicate(this.connection, ctx, counterparty.id, inn);
        if (twin)
            return skip(
                'inn_duplicate',
                'INN is used by another counterparty with portal access',
                label,
            );
        return applied(label);
    }

    async apply(
        ctx: RequestContext,
        targetId: string,
        parameters: BulkParameters,
    ): Promise<BulkRecordVerdict> {
        const counterparty = await this.find(ctx, targetId);
        if (!counterparty) return skip('not_found', 'Counterparty not found', null);
        const label = counterparty.shortName;
        try {
            if ((parameters.action as PortalAccessAction) === 'deactivate') {
                await this.portalAccess.revoke(ctx, counterparty.id);
            } else {
                await this.portalAccess.activate(ctx, counterparty.id);
            }
            return applied(label);
        } catch (e) {
            if (e instanceof ForbiddenError)
                return skip('out_of_scope', 'Outside your scope', null);
            if (e instanceof PortalAccessPreconditionError) return skip(e.code, e.message, label);
            throw e;
        }
    }

    visibleTargets(ctx: RequestContext, targetIds: string[]): Promise<Set<string>> {
        return visibleCounterpartyTargets(this.connection, this.accessScope, ctx, targetIds);
    }

    private find(ctx: RequestContext, targetId: string): Promise<Counterparty | null> {
        return findCounterpartyTarget(this.connection, ctx, targetId);
    }

    private writable(ctx: RequestContext, counterparty: Counterparty): Promise<boolean> {
        return isCounterpartyWritable(this.accessScope, ctx, counterparty);
    }
}
