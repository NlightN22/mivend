// Every code here has behaviour behind it in code; the client only translates them.
export const DOCUMENT_KINDS = [
    'special-terms',
    'rebate-agreement',
    'rebate-program',
    'marketing-activity',
];
export const REBATE_DOCUMENT_KINDS = ['rebate-agreement', 'rebate-program'];

const PRICE = ['extra-discount-percent', 'total-discount-from-list', 'fixed-amount', 'fixed-price'];
const SPECIAL_TERMS = [...PRICE, 'markup'];
export const MECHANICS = [
    ...SPECIAL_TERMS,
    'volume-threshold',
    'buy-x-get-y',
    'bundle',
    'free-delivery',
    'rebate',
];
export const DOCUMENT_MECHANICS: Record<string, string[]> = {
    'special-terms': SPECIAL_TERMS,
    'rebate-agreement': ['rebate'],
    'rebate-program': ['rebate'],
    'marketing-activity': MECHANICS.filter(code => code !== 'markup'),
};

export const PRESENCES = ['required', 'optional', 'hidden', 'locked'];
export const CONTROL_LEVELS = ['standard', 'enhanced'];
export const COMPATIBILITIES = ['largest-benefit', 'stackable'];

export const METRICS = [
    'turnover',
    'volume',
    'commitment-fulfilment',
    'growth',
    'assortment',
    'frequency',
    'purchase-structure',
    'payment-discipline',
];
// A rebate document is accrued by these only; a template naming another metric cannot be published for it.
export const CALCULATED_METRICS = [
    'turnover',
    'assortment',
    'growth',
    'volume',
    'commitment-fulfilment',
];
export const INTERVALS = ['month', 'quarter', 'half-year', 'year', 'end'];
export const GOAL_KINDS = ['threshold', 'commitment', 'agreed'];
export const BUDGET_POLICIES = ['stop', 'cut-proportionally', 'forecast-only'];
export const JOINING_MODES = ['manager', 'automatic'];

export interface TemplateFieldDef {
    code: string;
    type: 'percent' | 'money' | 'number' | 'text' | 'period';
    documentKinds: string[];
    // A document cannot exist without it, so it may be hidden only with a default.
    mandatory: boolean;
}

const field = (
    code: string,
    type: TemplateFieldDef['type'],
    documentKinds: string[],
    mandatory = false,
): TemplateFieldDef => ({ code, type, documentKinds, mandatory });

export const TEMPLATE_FIELDS: TemplateFieldDef[] = [
    field('period', 'period', DOCUMENT_KINDS, true),
    field('scope', 'text', ['special-terms', 'rebate-program', 'marketing-activity'], true),
    field('commitment', 'text', ['special-terms', 'rebate-agreement']),
    field('discountPercent', 'percent', ['special-terms', 'marketing-activity']),
    field('fixedAmount', 'money', ['special-terms', 'marketing-activity']),
    field('fixedPrice', 'money', ['special-terms', 'marketing-activity']),
    field('settlementInterval', 'text', REBATE_DOCUMENT_KINDS, true),
    field('ratePercent', 'percent', REBATE_DOCUMENT_KINDS, true),
    field('goalAmount', 'money', REBATE_DOCUMENT_KINDS),
    field('limitAmount', 'money', ['special-terms', 'rebate-agreement']),
    field('limitPerParticipant', 'money', ['rebate-program']),
    field('limitProgram', 'money', ['rebate-program']),
    field('threshold', 'number', ['marketing-activity']),
    field('giftQuantity', 'number', ['marketing-activity']),
    field('repeatLimit', 'number', ['marketing-activity']),
    field('budget', 'money', ['marketing-activity']),
    field('basis', 'text', DOCUMENT_KINDS),
];
