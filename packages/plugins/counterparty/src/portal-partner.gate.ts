import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { InternalServerError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import { PortalAccessPreconditionError } from './portal-access-precondition';

export interface PortalPartnerSource {
    // With lock the call takes the partner link lock for the rest of the caller's transaction.
    hasCurrentPartner(
        ctx: RequestContext,
        counterpartyId: ID,
        options: { lock: boolean },
    ): Promise<boolean>;
}

// The partners plugin registers the source; this plugin never imports it. Unregistered means refuse.
@Injectable()
export class PortalPartnerGate {
    private source: PortalPartnerSource | null = null;

    register(source: PortalPartnerSource): void {
        this.source = source;
    }

    // Call inside the portal-access transaction: the link cannot end until that transaction does.
    async assertHasPartner(ctx: RequestContext, counterpartyId: ID): Promise<void> {
        if (await this.read(ctx, counterpartyId, true)) return;
        throw new PortalAccessPreconditionError(
            'no_partner',
            `Counterparty ${counterpartyId} has no current partner — create a partner for it or add it to one before portal access`,
        );
    }

    hasPartner(ctx: RequestContext, counterpartyId: ID): Promise<boolean> {
        return this.read(ctx, counterpartyId, false);
    }

    private read(ctx: RequestContext, counterpartyId: ID, lock: boolean): Promise<boolean> {
        if (!this.source) throw new InternalServerError('The partners source is not connected');
        return this.source.hasCurrentPartner(ctx, counterpartyId, { lock });
    }
}
