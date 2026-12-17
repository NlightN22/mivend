// Every page and entity title carries a hint for one of these codes; texts live in i18n `glossary.<code>`.
export const GLOSSARY_TERMS = [
    'partner',
    'counterparty',
    'site',
    'portalUser',
    'portalAccess',
    'commercialOverview',
    'specialTerms',
    'rebateAgreement',
    'rebateProgram',
    'rebateSettlement',
    'marketingActivity',
    'mechanismTemplate',
] as const;

export type GlossaryTerm = (typeof GLOSSARY_TERMS)[number];
