import { Kind, type DocumentNode, type FieldDefinitionNode, type TypeNode } from 'graphql';
import { describe, expect, it } from 'vitest';

import { clientTermsSchema } from '../../client-terms.schema';

const FORBIDDEN = [
    'floor',
    'purchase',
    'cost',
    'reserve',
    'margin',
    'approv',
    'justification',
    'exception',
    'candidate',
    'trace',
    'scope',
    'counterpart',
];
const QUERIES = [
    'myCommercialTerms',
    'priceExplanation',
    'priceExplanationForVariant',
    'cartBenefits',
    'orderBenefits',
];

const namedType = (type: TypeNode): string =>
    type.kind === Kind.NAMED_TYPE ? type.name.value : namedType(type.type);

function fieldsByType(doc: DocumentNode): Map<string, FieldDefinitionNode[]> {
    const map = new Map<string, FieldDefinitionNode[]>();
    for (const def of doc.definitions) {
        if (def.kind !== Kind.OBJECT_TYPE_DEFINITION && def.kind !== Kind.OBJECT_TYPE_EXTENSION)
            continue;
        map.set(def.name.value, [...(map.get(def.name.value) ?? []), ...(def.fields ?? [])]);
    }
    return map;
}

// Every field of every type reachable from the customer queries; the response types are the guarded surface.
function responseFieldNames(doc: DocumentNode): string[] {
    const types = fieldsByType(doc);
    const seen = new Set<string>();
    const names: string[] = [];
    const visit = (typeName: string): void => {
        const fields = types.get(typeName);
        if (!fields || seen.has(typeName)) return;
        seen.add(typeName);
        for (const field of fields) {
            names.push(field.name.value);
            visit(namedType(field.type));
        }
    };
    for (const field of types.get('Query') ?? []) {
        if (QUERIES.includes(field.name.value)) visit(namedType(field.type));
    }
    return names;
}

describe('customer commercial terms schema guard', () => {
    it('reaches the response fields of every query', () => {
        expect(responseFieldNames(clientTermsSchema).sort()).toEqual(
            [
                'items',
                'totalItems',
                'uuid',
                'kind',
                'number',
                'title',
                'status',
                'percent',
                'productGroupName',
                'benefitType',
                'benefitType',
                'fixedPrice',
                'currencyCode',
                'validFrom',
                'validTo',
                'stoppedAt',
                'sourceKind',
                'sourceNumber',
                'sourceTitle',
                'percent',
                'referencePrice',
                'price',
                'applied',
                'next',
                'sourceKind',
                'sourceNumber',
                'sourceTitle',
                'percent',
                'lineCount',
                'orderLineId',
                'addQuantity',
                'percent',
                // The published steps of a ladder activity.
                'ladder',
                'metric',
                'steps',
                'threshold',
                'percent',
            ].sort(),
        );
    });

    it('declares the variant query with the same response type as the line query', () => {
        const query = fieldsByType(clientTermsSchema)
            .get('Query')
            ?.find(f => f.name.value === 'priceExplanationForVariant');
        expect(query && namedType(query.type)).toBe('PriceExplanation');
        expect(query?.arguments?.map(a => a.name.value)).toEqual(['variantId']);
    });

    it('no response field name carries a forbidden word', () => {
        const hits = responseFieldNames(clientTermsSchema).filter(name =>
            FORBIDDEN.some(word => name.toLowerCase().includes(word)),
        );
        expect(hits).toEqual([]);
    });

    it('the guard itself catches the forbidden names', () => {
        const bad = [
            'counterpartyIds',
            'approvalId',
            'costPrice',
            'floorPrice',
            'decisionTrace',
            'rebateReserve',
        ];
        expect(bad.filter(name => FORBIDDEN.some(w => name.toLowerCase().includes(w)))).toEqual(
            bad,
        );
    });
});
