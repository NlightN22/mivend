import { Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import type { CharacteristicFilterKey } from './characteristic-filter-keys';
import { CharacteristicFilterKeysService } from './characteristic-filter-keys.service';

@Resolver()
export class CharacteristicFilterKeysResolver {
    constructor(private readonly keys: CharacteristicFilterKeysService) {}

    // Scans the typed table: an editor-time query, not for a hot path.
    @Query()
    @Allow(Permission.ReadCatalog)
    characteristicFilterKeys(@Ctx() ctx: RequestContext): Promise<CharacteristicFilterKey[]> {
        return this.keys.list(ctx);
    }
}
