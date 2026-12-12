import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { InternalServerError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { PortalAccessPreconditionError } from './portal-access-precondition';

// A partner outside the caller's partner scope keeps the object but drops id, number and name.
export interface CurrentPartnerRef {
    id: string | null;
    number: string | null;
    name: string | null;
}

export interface PortalPartnerSource {
    // With lock the call takes the partner link lock for the rest of the caller's transaction.
    hasCurrentPartner(
        ctx: RequestContext,
        counterpartyId: ID,
        options: { lock: boolean },
    ): Promise<boolean>;
    // A boolean SQL predicate: the counterparty row `alias` has a current partner.
    currentPartnerSql(alias: string): string;
    // One entry per counterparty that has a current partner, masked by the caller's partner scope; at most one query.
    currentPartners(
        ctx: RequestContext,
        counterpartyIds: readonly number[],
    ): Promise<Map<string, CurrentPartnerRef>>;
}

let sqlSource: PortalPartnerSource | null = null;

// Static SQL (list filters, readiness) is built far from the injector, so the source is also held here.
export function currentPartnerSql(alias: string): string {
    if (!sqlSource) throw new InternalServerError('The partners source is not connected');
    return sqlSource.currentPartnerSql(alias);
}

// The partners plugin registers the source; this plugin never imports it. Unregistered means refuse.
@Injectable()
export class PortalPartnerGate {
    private source: PortalPartnerSource | null = null;

    register(source: PortalPartnerSource): void {
        this.source = source;
        sqlSource = source;
    }

    // Call inside the portal-access transaction: the link cannot end until that transaction does.
    async assertHasPartner(ctx: RequestContext, counterpartyId: ID): Promise<void> {
        if (await this.read(ctx, counterpartyId, true)) return;
        throw new PortalAccessPreconditionError(
            'no_partner',
            `Counterparty ${counterpartyId} has no current partner — create a partner for it or add it to one before portal access`,
        );
    }

    currentPartners(
        ctx: RequestContext,
        counterpartyIds: readonly number[],
    ): Promise<Map<string, CurrentPartnerRef>> {
        if (!this.source) throw new InternalServerError('The partners source is not connected');
        return this.source.currentPartners(ctx, counterpartyIds);
    }

    hasPartner(ctx: RequestContext, counterpartyId: ID): Promise<boolean> {
        return this.read(ctx, counterpartyId, false);
    }

    private read(ctx: RequestContext, counterpartyId: ID, lock: boolean): Promise<boolean> {
        if (!this.source) throw new InternalServerError('The partners source is not connected');
        return this.source.hasCurrentPartner(ctx, counterpartyId, { lock });
    }
}
