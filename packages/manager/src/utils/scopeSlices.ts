export const SCOPE_SUBJECTS = ['partner', 'counterparty', 'product', 'order'] as const;
export type ScopeSubject = (typeof SCOPE_SUBJECTS)[number];

export type SliceInput =
    | 'group'
    | 'counterparty'
    | 'partner'
    | 'territory'
    | 'region'
    | 'product'
    | 'brand'
    | 'category'
    | 'branch'
    | 'priceType'
    | 'manager'
    | 'channel'
    | 'partnerStatus'
    | 'boolean'
    | 'money'
    | 'moneyMinor'
    | 'text';

// How each catalogued slice gets its value; a slice without an entry is not offered (no typed codes).
const INPUTS: Record<string, SliceInput> = {
    'counterparty.group': 'group',
    'counterparty.branch': 'branch',
    'counterparty.priceType': 'priceType',
    'counterparty.manager': 'manager',
    'counterparty.region': 'region',
    'counterparty.member': 'counterparty',
    'counterparty.partner': 'partner',
    'counterparty.active': 'boolean',
    'counterparty.creditLimit': 'money',
    'counterparty.territory': 'territory',
    'counterparty.channel': 'channel',
    'counterparty.commitmentUnreachable': 'boolean',
    'partner.member': 'partner',
    'partner.status': 'partnerStatus',
    'partner.group': 'group',
    'product.member': 'product',
    'product.brand': 'brand',
    'product.category': 'category',
    'product.name': 'text',
    'order.total': 'moneyMinor',
};

export const inputOf = (sliceKey: string): SliceInput | null => INPUTS[sliceKey] ?? null;

export const isNumberInput = (input: SliceInput | null): boolean =>
    input === 'money' || input === 'moneyMinor';

export const SIMPLE_SLICES: Record<ScopeSubject, string[]> = {
    partner: ['partner.member', 'partner.group', 'partner.status'],
    counterparty: [
        'counterparty.member',
        'counterparty.partner',
        'counterparty.group',
        'counterparty.territory',
        'counterparty.channel',
    ],
    product: ['product.brand', 'product.category', 'product.member'],
    order: [],
};
