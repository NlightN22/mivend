import type { TemplateContent } from './mechanism-template.types';

export interface CatalogTemplate extends Omit<TemplateContent, 'name' | 'purpose'> {
    key: string;
    status: 'published' | 'draft';
}

const INTERVAL_LIST = ['month', 'quarter', 'half-year', 'year', 'end'];

const entry = (
    key: string,
    documentKinds: string[],
    mechanics: string[],
    patch: Partial<CatalogTemplate> = {},
): CatalogTemplate => ({
    key,
    status: 'draft',
    documentKinds,
    mechanics,
    allowedRoles: [],
    fieldRules: [],
    controlLevel: 'standard',
    compatibility: 'largest-benefit',
    metrics: [],
    intervals: [],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
    ...patch,
});

const agreement = (
    key: string,
    metric: string,
    patch: Partial<CatalogTemplate> = {},
): CatalogTemplate =>
    entry(key, ['rebate-agreement'], ['rebate'], {
        metrics: [metric],
        intervals: INTERVAL_LIST,
        ...patch,
    });

const program = (key: string, patch: Partial<CatalogTemplate> = {}): CatalogTemplate =>
    entry(key, ['rebate-program'], ['rebate'], {
        metrics: ['turnover'],
        intervals: INTERVAL_LIST,
        goalKinds: ['threshold', 'commitment', 'agreed'],
        budgetPolicies: ['stop', 'cut-proportionally', 'forecast-only'],
        joiningModes: ['manager'],
        ...patch,
    });

// The built-in catalog, seeded once per key; afterwards the database row is what people edit.
export const MECHANISM_TEMPLATE_CATALOG: CatalogTemplate[] = [
    agreement('rebate-turnover', 'turnover', { status: 'published' }),
    agreement('rebate-turnover-progressive', 'turnover', {
        status: 'published',
        scaleMethod: 'progressive',
    }),
    program('rebate-program-turnover', { status: 'published' }),
    program('rebate-program-volume', {
        status: 'published',
        metrics: ['volume'],
        // A kilogram scale takes no participant goals, which are money.
        goalKinds: ['threshold'],
    }),
    program('rebate-program-growth', {
        status: 'published',
        metrics: ['growth'],
        // The comparison base is per participant, so no money goal stands beside the percent scale.
        goalKinds: ['threshold'],
    }),
    entry('commitment-discount', ['special-terms'], ['extra-discount-percent']),
    // Judged once over the whole period of the commitment.
    agreement('rebate-fulfilment', 'commitment-fulfilment', { intervals: ['end'] }),
    agreement('rebate-volume', 'volume', { status: 'published' }),
    agreement('rebate-growth', 'growth'),
    agreement('rebate-assortment', 'assortment'),
    agreement('rebate-payment-discipline', 'payment-discipline'),
    program('mass-bonus-program'),
    entry('volume-promotion', ['marketing-activity'], ['volume-threshold']),
    entry('gift-for-purchase', ['marketing-activity'], ['buy-x-get-y']),
    entry(
        'combined-activity',
        ['marketing-activity'],
        ['extra-discount-percent', 'volume-threshold', 'buy-x-get-y', 'free-delivery'],
    ),
];

// The two templates seeded before this catalog keep their original name keys.
export const catalogNameKey = (key: string): string =>
    key === 'rebate-turnover'
        ? 'rebate.template.turnover'
        : key === 'rebate-program-turnover'
          ? 'rebate.template.programTurnover'
          : `mechanism.template.${key}`;
