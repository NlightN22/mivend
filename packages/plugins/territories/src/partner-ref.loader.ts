import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    CounterpartyPartnerLookupService,
    type CounterpartyPartnerRef,
} from '@mivend/plugin-partners';

interface Batch {
    ids: Set<number>;
    found: Promise<Map<number, CounterpartyPartnerRef>>;
}

// Field resolvers of one list run in one tick, so the whole page is looked up by one query.
@Injectable()
export class PartnerRefLoader {
    private readonly batches = new WeakMap<RequestContext, Batch>();

    constructor(private readonly lookup: CounterpartyPartnerLookupService) {}

    async load(
        ctx: RequestContext,
        counterpartyId: string | number | null,
    ): Promise<CounterpartyPartnerRef | null> {
        if (counterpartyId === null) return null;
        const id = Number(counterpartyId);
        const batch = this.batches.get(ctx) ?? this.open(ctx);
        batch.ids.add(id);
        return (await batch.found).get(id) ?? null;
    }

    private open(ctx: RequestContext): Batch {
        const ids = new Set<number>();
        const found = new Promise<void>(resolve => setImmediate(resolve)).then(() => {
            this.batches.delete(ctx);
            return this.lookup.visiblePartnersOf(ctx, [...ids]);
        });
        const batch = { ids, found };
        this.batches.set(ctx, batch);
        return batch;
    }
}
