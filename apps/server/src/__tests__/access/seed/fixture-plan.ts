export type ActorKey =
    | 'manager-a'
    | 'manager-b'
    | 'head-a'
    | 'head-b'
    | 'head-default'
    | 'operator-a'
    | 'director';
export type ScopeKind = 'own' | 'branch' | 'all';
export type CounterpartyKey = 'a-own' | 'a-free' | 'a-point' | 'b-own' | 'b-team' | 'none';
export type CustomerKey = 'customer-a' | 'customer-b';

export const STAFF_PASSWORD = 'access-test-password';
export const CUSTOMER_PASSWORD = 'access-test-password';

export const BRANCH_NAMES = { a: 'Access branch A', b: 'Access branch B' } as const;
export const DEPARTMENTS = {
    a: 'access-dept-a',
    b: 'access-dept-b',
    default: 'access-dept-default',
    root: 'access-dept-root',
};
// The server bootstraps this branch from BOOTSTRAP_BRANCH_NAMES and makes it the global default.
export const DEFAULT_BRANCH_ERP_ID = 'mivend-bootstrap:Default';

export interface StaffPlan {
    key: ActorKey;
    role: string;
    scope: ScopeKind;
    department: string;
}

export const STAFF: StaffPlan[] = [
    { key: 'manager-a', role: 'manager', scope: 'own', department: DEPARTMENTS.a },
    { key: 'manager-b', role: 'manager', scope: 'own', department: DEPARTMENTS.b },
    { key: 'head-a', role: 'department-head', scope: 'branch', department: DEPARTMENTS.a },
    { key: 'operator-a', role: 'operator', scope: 'branch', department: DEPARTMENTS.a },
    { key: 'head-b', role: 'department-head', scope: 'branch', department: DEPARTMENTS.b },
    {
        key: 'head-default',
        role: 'department-head',
        scope: 'branch',
        department: DEPARTMENTS.default,
    },
    { key: 'director', role: 'general-director', scope: 'all', department: DEPARTMENTS.root },
];

export const staffEmail = (key: ActorKey): string => `${key}@access.test`;

export interface CounterpartyPlan {
    key: CounterpartyKey;
    department: string;
    manager: ActorKey | null;
}

// a-point's point is serviced by branch B; b-team has manager-a as a team observer.
export const COUNTERPARTIES: CounterpartyPlan[] = [
    { key: 'a-own', department: DEPARTMENTS.a, manager: 'manager-a' },
    { key: 'a-free', department: DEPARTMENTS.a, manager: null },
    { key: 'a-point', department: DEPARTMENTS.a, manager: 'manager-a' },
    { key: 'b-own', department: DEPARTMENTS.b, manager: 'manager-b' },
    { key: 'b-team', department: DEPARTMENTS.b, manager: null },
    { key: 'none', department: DEPARTMENTS.root, manager: null },
];

// A client without a manager has no branch of its own in the ERP exchange, so staff place it by an override.
export const placedBranch = (c: CounterpartyPlan): 'a' | 'b' | null =>
    c.manager
        ? null
        : c.department === DEPARTMENTS.a
          ? 'a'
          : c.department === DEPARTMENTS.b
            ? 'b'
            : null;

export const counterpartyErpId = (key: CounterpartyKey): string => `access-cp-${key}`;
export const counterpartyName = (key: CounterpartyKey): string => `Access client ${key}`;

export const TEAM_OBSERVER = { counterparty: 'b-team', actor: 'manager-a' } as const;
// Teams on clients their member already sees, so each scoped actor misses at least one team.
export const BRANCH_TEAMS: { counterparty: CounterpartyKey; actor: ActorKey }[] = [
    { counterparty: 'a-own', actor: 'head-a' },
    { counterparty: 'b-own', actor: 'head-b' },
];
export const STANDING_GRANT = { grantee: 'operator-a', manager: 'manager-b' } as const;
export const POINT_OVERRIDE = { counterparty: 'a-point', branch: 'b' } as const;

export const CUSTOMERS: { key: CustomerKey; counterparty: CounterpartyKey }[] = [
    { key: 'customer-a', counterparty: 'a-own' },
    { key: 'customer-b', counterparty: 'b-own' },
];
// Every counterparty bound to a portal login (customers, portal and order customers) belongs to the seed partner.
export const SEED_PARTNER_MEMBERS: CounterpartyKey[] = [
    'a-own',
    'b-own',
    'b-team',
    'none',
    'a-point',
];
export const customerEmail = (key: CustomerKey): string => `${key}@access.test`;

// Price types and discount grants (#263 groups 05-07): each branch lists only its own customer type.
export const PRICE_TYPES = {
    a: 'access-pt-a',
    b: 'access-pt-b',
    purchase: 'access-pt-purchase',
} as const;
export const PRICED_PRODUCT = {
    sku: 'ACCESS-PT-SKU',
    prices: { a: 120, b: 110, purchase: 80 },
    floorMultiplier: 1.5,
} as const;
export const BRANCH_PRICE_TYPE = { a: PRICE_TYPES.a, b: PRICE_TYPES.b } as const;
export const ALLOWED_PRICE_TYPES: Partial<Record<ActorKey, string[]>> = {
    'manager-a': [PRICE_TYPES.a],
    'operator-a': [PRICE_TYPES.a],
    'manager-b': [PRICE_TYPES.b],
};
export type GrantKey = 'allowed' | 'hidden' | 'confidential';
export const GRANTS: Record<GrantKey, { code: string }> = {
    allowed: { code: PRICE_TYPES.a },
    hidden: { code: PRICE_TYPES.b },
    confidential: { code: PRICE_TYPES.purchase },
};
export const grantJustification = (key: GrantKey): string => `access-grant-${key}`;

// Trading points (#263 group 18): read-time branch is the point override, else the counterparty branch.
export const VISIBLE_POINTS: Record<ActorKey, CounterpartyKey[]> = {
    'manager-a': ['a-own', 'a-point', 'b-team'],
    'manager-b': ['b-own'],
    'head-a': ['a-own', 'a-free', 'a-point'],
    'operator-a': ['a-own', 'a-free', 'a-point', 'b-own'],
    'head-b': ['a-point', 'b-own', 'b-team'],
    'head-default': ['none'],
    director: ['a-own', 'a-free', 'a-point', 'b-own', 'b-team', 'none'],
};

// Portal customers (#263 groups 21-22): a customer of the team client and of the branch-less client.
export const PORTAL_CUSTOMERS: { email: string; counterparty: CounterpartyKey }[] = [
    { email: 'customer-team@access.test', counterparty: 'b-team' },
    { email: 'customer-branchless@access.test', counterparty: 'none' },
];
export const PORTAL_ACCESS_MANAGERS: ActorKey[] = [
    'director',
    'manager-a',
    'manager-b',
    'head-a',
    'head-b',
    'head-default',
];

// The union of docs/access-control.md for this seed, spelled out instead of recomputed.
export const VISIBLE_COUNTERPARTIES: Record<ActorKey, CounterpartyKey[]> = {
    'manager-a': ['a-own', 'a-point', 'b-team'],
    'manager-b': ['b-own'],
    'head-a': ['a-own', 'a-free', 'a-point'],
    'operator-a': ['a-own', 'a-free', 'a-point', 'b-own'],
    'head-b': ['b-own', 'b-team'],
    'head-default': [],
    director: ['a-own', 'a-free', 'a-point', 'b-own', 'b-team', 'none'],
};

// Orders, proformas and payments (#263 groups 13-16, 19, 20); every order goes through the Shop API checkout.
export type OrderKey = 'a-own' | 'a-own-paid' | 'a-point' | 'none' | 'b-own';
export type OrderCustomerKey = CustomerKey | 'customer-a-point' | 'customer-branchless';
export type PaymentKey = 'a-own-paid' | 'a-point' | 'b-own';

// Portal customers of the a-point and branch-less clients; customer-branchless is also a PORTAL_CUSTOMERS row.
export const ORDER_CUSTOMERS: { key: OrderCustomerKey; counterparty: CounterpartyKey }[] = [
    { key: 'customer-a-point', counterparty: 'a-point' },
    { key: 'customer-branchless', counterparty: 'none' },
];
export const orderCustomerEmail = (key: OrderCustomerKey): string => `${key}@access.test`;

export const PRODUCT = {
    sku: 'ACCESS-SKU-1',
    price: 1000,
    purchasePrice: 600,
    stock: 1000,
} as const;
export const WAREHOUSES = {
    a: 'access-wh-a',
    b: 'access-wh-b',
    default: 'access-wh-default',
} as const;

export interface OrderPlan {
    key: OrderKey;
    customer: OrderCustomerKey;
    counterparty: CounterpartyKey;
    // issued-cancelled: one withdrawn and one current issued proforma; paid: one paid proforma with a refund.
    proformas: 'none' | 'issued-cancelled' | 'paid';
}

export const ORDERS: OrderPlan[] = [
    { key: 'a-own', customer: 'customer-a', counterparty: 'a-own', proformas: 'issued-cancelled' },
    { key: 'a-own-paid', customer: 'customer-a', counterparty: 'a-own', proformas: 'paid' },
    { key: 'a-point', customer: 'customer-a-point', counterparty: 'a-point', proformas: 'paid' },
    { key: 'none', customer: 'customer-branchless', counterparty: 'none', proformas: 'none' },
    { key: 'b-own', customer: 'customer-b', counterparty: 'b-own', proformas: 'paid' },
];

// Customer (sale) contracts listed by myContracts, next to every counterparty's main contract.
export const CUSTOMER_CONTRACTS: Partial<Record<CounterpartyKey, string>> = {
    'a-own': 'access-cp-a-own-sale',
    'b-own': 'access-cp-b-own-sale',
};
export const saleContractName = (key: CounterpartyKey): string => `Sale contract ${key}`;
// What orderContracts lists for an order: the client's main contract and its sale contract.
export const orderContractErpIds = (key: CounterpartyKey): string[] =>
    [`${counterpartyErpId(key)}-contract`, CUSTOMER_CONTRACTS[key]]
        .filter((c): c is string => c !== undefined)
        .sort();

// Read-time order branch: point override, else counterparty branch (docs/access-control.md).
// Branch scope sees its branch's orders plus own, team, granted and reporting-team (#467: head-a reads manager-a's
// a-point order serviced by branch B) clients' orders anywhere;
// an order with no branch is visible to scope all only (#286).
export const VISIBLE_ORDERS: Record<ActorKey, OrderKey[]> = {
    'manager-a': ['a-own', 'a-own-paid', 'a-point'],
    'manager-b': ['b-own'],
    'head-a': ['a-own', 'a-own-paid', 'a-point'],
    'operator-a': ['a-own', 'a-own-paid', 'b-own'],
    'head-b': ['a-point', 'b-own'],
    'head-default': [],
    director: ['a-own', 'a-own-paid', 'a-point', 'none', 'b-own'],
};

// The a-own proformas follow their orders' point: home in branch A, moved when the point is serviced by B.
export const VISIBLE_A_OWN_PROFORMAS: Record<'home' | 'moved', ActorKey[]> = {
    home: ['manager-a', 'head-a', 'operator-a', 'director'],
    moved: ['manager-a', 'head-a', 'head-b', 'director'],
};

// A payment follows its proforma, which follows its order.
export const VISIBLE_PAYMENTS: Record<ActorKey, PaymentKey[]> = {
    'manager-a': ['a-own-paid', 'a-point'],
    'manager-b': ['b-own'],
    'head-a': ['a-own-paid', 'a-point'],
    'operator-a': ['a-own-paid', 'b-own'],
    'head-b': ['a-point', 'b-own'],
    'head-default': [],
    director: ['a-own-paid', 'a-point', 'b-own'],
};

// Settlement documents and balances (#263 group 17) on the customer contracts; numbers are unique per run.
export type SettlementCategory = 'sale' | 'payment';
export const SETTLEMENT_TYPES: Record<SettlementCategory, string> = {
    sale: 'access-sale',
    payment: 'access-payment',
};
export const SETTLEMENT_NUMBERS: Record<CustomerKey, Record<SettlementCategory, string>> = {
    'customer-a': { sale: '9511', payment: '9512' },
    'customer-b': { sale: '9521', payment: '9522' },
};

// ERP customer claims (#333): one live per customer, plus a tombstone and a claim of an unknown counterparty.
export const ERP_CLAIM_NUMBERS: Record<CustomerKey, string> = {
    'customer-a': '9611',
    'customer-b': '9621',
};
export const ERP_CLAIM_DELETED = '9631';
export const ERP_CLAIM_UNKNOWN_COUNTERPARTY = '9641';

// ERP powers of attorney (#333): one live per customer contract, a row of a deleted contract and one of an unknown contract.
export const ERP_POA_NUMBERS: Record<CustomerKey, string> = {
    'customer-a': '9711',
    'customer-b': '9721',
};
export const ERP_POA_DELETED_CONTRACT = '9731';
export const ERP_POA_UNKNOWN_CONTRACT = '9741';
// Roles above manager: the actors holding ReadDeletedContractPowerOfAttorney.
export const POA_DELETED_READERS: ActorKey[] = ['head-a', 'head-b', 'head-default', 'director'];

// Portal clients that resolve no price type (#530), one per reason: no open partner link, or a partner without a price type.
export type GapReason = 'no-partner' | 'price-type-not-set';
export interface GapClientPlan {
    erpId: string;
    branch: 'a' | 'b';
    reason: GapReason;
}
export const GAP_CLIENTS: GapClientPlan[] = [
    { erpId: 'access-gap-no-partner-a', branch: 'a', reason: 'no-partner' },
    { erpId: 'access-gap-no-type-a', branch: 'a', reason: 'price-type-not-set' },
    { erpId: 'access-gap-no-partner-b', branch: 'b', reason: 'no-partner' },
    { erpId: 'access-gap-no-type-b', branch: 'b', reason: 'price-type-not-set' },
];
export const gapClientName = (erpId: string): string => `Access gap ${erpId}`;
// Unassigned clients: only their branch's branch scope and scope 'all' see them.
export const VISIBLE_GAP_BRANCHES: Record<ActorKey, ('a' | 'b')[]> = {
    'manager-a': [],
    'manager-b': [],
    'head-a': ['a'],
    'operator-a': ['a'],
    'head-b': ['b'],
    'head-default': [],
    director: ['a', 'b'],
};

// Entity history (#263): ReadEntityHistory holders see versions of the counterparties they see and of
// those counterparties' points only; a servicing branch gets no history. Grant history follows the grant list.
export const HISTORY_READERS: ActorKey[] = ['head-a', 'head-b', 'head-default', 'director'];
export const GRANT_HISTORY_READERS: ActorKey[] = ['head-a', 'director'];
// Change journal (#323): ReadChangeJournal goes to the same roles and follows the same per-entity rules.
export const CHANGE_JOURNAL_READERS: ActorKey[] = HISTORY_READERS;

// Order broadcasts (#263): one per seeded order, shown to the order's viewers, plus one with no order for all.
export const NOTIFICATION_MARKER = 'Access notice';
export const notificationTitle = (key: OrderKey | 'general'): string =>
    `${NOTIFICATION_MARKER} ${key}`;

// Payment reconciliation notices (#276): one per counterparty, plus one without any reference (unscoped staff only).
export const PAYMENT_NOTICE_MARKER = 'Access payment notice';
export const paymentNoticeTitle = (key: CounterpartyKey | 'unreferenced'): string =>
    `${PAYMENT_NOTICE_MARKER} ${key}`;

// Credit-term extension requests (#263): each branch client's manager files one.
export type ApprovalKey = 'a-own' | 'b-own';
export const APPROVAL_REQUESTERS: Record<ApprovalKey, ActorKey> = {
    'a-own': 'manager-a',
    'b-own': 'manager-b',
};
export const APPROVAL_READERS: ActorKey[] = [
    'manager-a',
    'manager-b',
    'head-a',
    'head-b',
    'head-default',
    'director',
];
// Hold no RequestCreditTermApproval, so they read no term request.
export const APPROVAL_NON_READERS: ActorKey[] = ['operator-a'];

// ERP sales documents (#394): documents of the a-own and b-own orders; a work result's employee id must never be returned.
export const SALES_DOC_ORDER_ERP_ID: Record<'a-own' | 'b-own', string> = {
    'a-own': 'access-erp-order-a-own',
    'b-own': 'access-erp-order-b-own',
};
export const SALES_DOC_PRODUCT_ERP_ID = 'access-erp-product';
export const SALES_DOC_EMPLOYEE_ID = 'access-employee-secret';
export const RETURN_AMOUNT_MINOR = 123456;
export const SALES_DOC_NUMBERS = {
    picking: '8101',
    picked: '8102',
    returnPosted: '8103',
    returnUnposted: '8104',
    returnMarked: '8105',
    returnDeleted: '8106',
    returnUnlinked: '8107',
    foreignPicking: '8108',
    returnOtherClient: '8109',
} as const;

// Shipment-time discount facts (#156): the condition text is internal and must never reach a customer.
export const GRANTED_DISCOUNT_SECRET_CONDITION = 'access-secret-manual-condition';
export const GRANTED_DISCOUNT_NUMBERS = {
    own: '8201',
    ownUnposted: '8202',
    foreign: '8203',
} as const;
export const GRANTED_DISCOUNT_AMOUNT_MINOR = { own: 1250, foreign: 9999 } as const;
