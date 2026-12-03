import { Parent, ResolveField, Resolver } from '@nestjs/graphql';

import type { CharacteristicKindFacet } from './search-service.client';

// The internal backend returns no kinds (parity no-op, typedCharacteristicFilters=false).
@Resolver('SearchResponse')
export class SearchCharacteristicKindsResolver {
    @ResolveField()
    characteristicKinds(
        @Parent() parent: { characteristicKinds?: CharacteristicKindFacet[] },
    ): CharacteristicKindFacet[] {
        return parent.characteristicKinds ?? [];
    }
}
