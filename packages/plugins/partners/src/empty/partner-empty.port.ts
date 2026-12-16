import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export type EmptyDecision = 'deactivated' | 'task' | 'has-link' | 'skipped';

export interface EmptyEvaluation {
    decision: EmptyDecision;
    detail: string | null;
}

export interface EmptyOptions {
    dryRun: boolean;
    allowTask: boolean;
}

export type EmptyPartnerHandler = (
    ctx: RequestContext,
    partnerId: number,
    options: EmptyOptions,
) => Promise<EmptyEvaluation>;

// The approvals plugin knows what hangs on a partner and talks to the task service; this plugin never imports it.
@Injectable()
export class PartnerEmptyPort {
    private handler: EmptyPartnerHandler | null = null;

    register(handler: EmptyPartnerHandler): void {
        this.handler = handler;
    }

    async evaluate(
        ctx: RequestContext,
        partnerId: number,
        options: EmptyOptions,
    ): Promise<EmptyEvaluation> {
        if (!this.handler) return { decision: 'skipped', detail: 'not-connected' };
        return this.handler(ctx, partnerId, options);
    }
}
