import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export interface PartnerMembershipHandlers {
    merge: (ctx: RequestContext, sourcePartnerId: number, targetPartnerId: number) => Promise<void>;
    split: (ctx: RequestContext, sourcePartnerId: number, newPartnerId: number) => Promise<void>;
}

// The territories plugin registers how a merge or split carries the partner's territory members; this plugin never imports it.
// Handlers run inside the structure transaction, after the partner locks and before any channel lock.
@Injectable()
export class PartnerMembershipPort {
    private handlers: PartnerMembershipHandlers | null = null;

    register(handlers: PartnerMembershipHandlers): void {
        this.handlers = handlers;
    }

    async merge(ctx: RequestContext, sourceId: number, targetId: number): Promise<void> {
        await this.handlers?.merge(ctx, sourceId, targetId);
    }

    async split(ctx: RequestContext, sourceId: number, newId: number): Promise<void> {
        await this.handlers?.split(ctx, sourceId, newId);
    }
}
