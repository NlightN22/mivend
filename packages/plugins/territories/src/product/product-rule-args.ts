import type {
    ProductRuleFilter,
    ProductRuleInput,
    TypedCharacteristic,
} from './product-rule-types';

type IdLike = string | number;

export interface RuleInputArgs {
    exclude: boolean;
    validTo?: string | null;
    filter: {
        collectionIds?: IdLike[] | null;
        manufacturerIds?: IdLike[] | null;
        properties?: IdLike[][] | null;
        namePart?: string | null;
        characteristics?: TypedCharacteristic[] | null;
        productIds?: IdLike[] | null;
    };
}

const nums = (values: readonly IdLike[] | null | undefined): number[] | undefined =>
    values ? values.map(Number) : undefined;

export function toRuleInputs(args: readonly RuleInputArgs[]): ProductRuleInput[] {
    return args.map(rule => {
        const filter: ProductRuleFilter = {
            collectionIds: nums(rule.filter.collectionIds),
            manufacturerIds: nums(rule.filter.manufacturerIds),
            properties: rule.filter.properties?.map(values => values.map(Number)),
            namePart: rule.filter.namePart ?? undefined,
            characteristics: rule.filter.characteristics ?? undefined,
            productIds: nums(rule.filter.productIds),
        };
        return { exclude: rule.exclude, validTo: rule.validTo ?? null, filter };
    });
}
