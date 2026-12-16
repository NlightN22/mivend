import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export type OrderRecomputeHook = (ctx: RequestContext, orderId: string) => Promise<void>;

// Lets a plugin that depends on reservation join the staff "recompute checks" action without a dependency cycle.
@Injectable()
export class OrderRecomputeHookRegistry {
    private readonly hooks: OrderRecomputeHook[] = [];

    register(hook: OrderRecomputeHook): void {
        this.hooks.push(hook);
    }

    async run(ctx: RequestContext, orderId: string): Promise<void> {
        for (const hook of this.hooks) await hook(ctx, orderId);
    }
}
