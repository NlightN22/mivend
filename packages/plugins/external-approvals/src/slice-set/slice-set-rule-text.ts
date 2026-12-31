import type { ProductRuleFilter, TypedCharacteristic } from 'shared';

export interface RuleNames {
    collections: Map<number, string>;
    manufacturers: Map<number, string>;
    facetValues: Map<number, string>;
    products: Map<number, string>;
}

const MAX_TEXT = 500;

// Cuts to the contract length with an ellipsis; a blank text becomes the fallback.
export function fit(text: string, max: number, fallback: string): string {
    const t = text.trim();
    if (t === '') return fallback;
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

const named = (ids: number[] | undefined, names: Map<number, string>): string[] =>
    (ids ?? []).flatMap(id => names.get(id) ?? []);

function characteristic(c: TypedCharacteristic): string {
    if (c.kind === 'boolean') return `${c.key}: ${c.value ? 'да' : 'нет'}`;
    if (c.kind === 'text') return `${c.key} содержит "${c.contains ?? ''}"`;
    const from = c.min === undefined ? '' : ` от ${c.min}`;
    const to = c.max === undefined ? '' : ` до ${c.max}`;
    return `${c.key}${from}${to}`;
}

// The conditions of one rule are ANDed; the names inside one condition are ORed.
export function ruleText(exclude: boolean, filter: ProductRuleFilter, names: RuleNames): string {
    const parts: string[] = [];
    const add = (label: string, values: string[]): void => {
        if (values.length > 0) parts.push(`${label}: ${values.join(' или ')}`);
    };
    add('Группа товаров', named(filter.collectionIds, names.collections));
    add('Бренд', named(filter.manufacturerIds, names.manufacturers));
    for (const values of filter.properties ?? []) add('Свойство', named(values, names.facetValues));
    if (filter.namePart) parts.push(`Название содержит "${filter.namePart}"`);
    for (const c of filter.characteristics ?? []) parts.push(characteristic(c));
    add('Товар', named(filter.productIds, names.products));
    const body = parts.length > 0 ? parts.join('; ') : 'Все товары';
    return fit(`${exclude ? 'Исключить' : 'Включить'}: ${body}`, MAX_TEXT, 'Правило');
}
