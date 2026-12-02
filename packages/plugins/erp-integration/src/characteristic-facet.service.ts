import { Injectable } from '@nestjs/common';
import { LanguageCode } from '@vendure/common/lib/generated-types';
import type { ID } from '@vendure/common/lib/shared-types';
import {
    Facet,
    FacetService,
    FacetValueService,
    RequestContext,
    TransactionalConnection,
} from '@vendure/core';
import { characteristicFacetCode, withAggregateLock } from 'shared';

import type { FacetPair } from './property-facet-resolver';

const KNOWN_TTL_MS = 60_000;

export const pairKey = (pair: FacetPair): string => `${pair.key}\u0000${pair.value}`;

// One Facet per ERP property (code characteristic:<name>) and one FacetValue per value text;
// product links are written by PropertyFacetLinkService.
@Injectable()
export class CharacteristicFacetService {
    // Loading every value of a facet per product event would dominate the inbox's time.
    private known = new Map<string, { values: Map<string, ID>; expiresAt: number }>();

    constructor(
        private facetService: FacetService,
        private facetValueService: FacetValueService,
        private connection: TransactionalConnection,
    ) {}

    forgetKnown(): void {
        this.known.clear();
    }

    // FacetService.create suffixes a clashing code (-2), so creation is serialized per key.
    async valueIds(ctx: RequestContext, pairs: FacetPair[]): Promise<Map<string, ID>> {
        const byKey = new Map<string, string[]>();
        for (const { key, value } of pairs) byKey.set(key, [...(byKey.get(key) ?? []), value]);
        const ids = new Map<string, ID>();
        for (const [key, values] of byKey) {
            const cached = this.known.get(key);
            const fresh = cached && cached.expiresAt > Date.now() ? cached.values : undefined;
            if (fresh && values.every(v => fresh.has(v))) {
                for (const value of values) ids.set(pairKey({ key, value }), fresh.get(value)!);
                continue;
            }
            await withAggregateLock(
                this.connection,
                ctx,
                `characteristic-facet:${key}`,
                async txCtx => {
                    const facet = await this.ensureFacet(txCtx, key);
                    const existing = await this.facetValueService.findByFacetId(txCtx, facet.id);
                    const known = new Map(existing.map(v => [v.code, v.id]));
                    for (const value of values) {
                        let id = known.get(value);
                        if (id === undefined) {
                            const created = await this.facetValueService.create(
                                txCtx,
                                facet as never,
                                {
                                    facetId: String(facet.id),
                                    code: value,
                                    translations: [{ languageCode: LanguageCode.en, name: value }],
                                },
                            );
                            id = created.id;
                            known.set(value, id);
                        }
                        ids.set(pairKey({ key, value }), id);
                    }
                    this.known.set(key, { values: known, expiresAt: Date.now() + KNOWN_TTL_MS });
                },
            );
        }
        return ids;
    }

    private async ensureFacet(ctx: RequestContext, key: string): Promise<Facet> {
        const code = characteristicFacetCode(key);
        const existing = await this.facetService.findByCode(ctx, code, LanguageCode.en);
        if (existing) return existing;
        return this.facetService.create(ctx, {
            code,
            isPrivate: false,
            translations: [{ languageCode: LanguageCode.en, name: key }],
        });
    }
}
