import { describe, expect, it } from 'vitest';
import {
    parse,
    type FragmentDefinitionNode,
    type GraphQLResolveInfo,
    type OperationDefinitionNode,
} from 'graphql';

import { selectsAny } from '../../selects-any';

function infoFor(query: string): GraphQLResolveInfo {
    const doc = parse(query);
    const op = doc.definitions.find(
        d => d.kind === 'OperationDefinition',
    ) as OperationDefinitionNode;
    const fragments = Object.fromEntries(
        doc.definitions
            .filter((d): d is FragmentDefinitionNode => d.kind === 'FragmentDefinition')
            .map(d => [d.name.value, d]),
    );
    return {
        fieldNodes: [op.selectionSet.selections[0]],
        fragments,
    } as unknown as GraphQLResolveInfo;
}

describe('selectsAny', () => {
    it('finds a field nested below the resolved field and inside a fragment', () => {
        const info = infoFor(
            'query { visibleOrders { items { ...F } } } fragment F on Order { code lines { id } }',
        );
        expect(selectsAny(info, ['lines'])).toBe(true);
    });

    it('is false when none of the names is selected', () => {
        const info = infoFor(
            'query { visibleOrders { totalItems items { code customer { firstName } } } }',
        );
        expect(selectsAny(info, ['lines', 'fulfillments', 'totalQuantity'])).toBe(false);
    });
});
