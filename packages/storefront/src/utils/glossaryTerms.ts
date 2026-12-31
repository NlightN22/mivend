// Every storefront page title carries a hint for one of these codes; texts live in i18n `glossary.<code>`.
export const GLOSSARY_TERMS = [
    'catalog',
    'cart',
    'checkout',
    'orders',
    'proformaInvoices',
    'settlements',
    'reconciliationActs',
    'contracts',
    'commercialTerms',
    'returns',
    'bonuses',
    'balance',
    'employees',
    'tradingPoints',
    'accountSettings',
    'notifications',
    'requests',
    'favorites',
] as const;

export type GlossaryTerm = (typeof GLOSSARY_TERMS)[number];
