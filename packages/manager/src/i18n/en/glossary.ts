export default {
    ask: 'What is {name}?',
    partner: {
        name: 'Partner',
        short: 'The unit managing commercial relations, combining one or more counterparties.',
        purpose:
            'Use it to see credit, structure, sites, access and terms of one commercial client in one card.',
        how: 'Open the partner card, work through its tabs; changes of credit go through an approval.',
    },
    counterparty: {
        name: 'Counterparty',
        short: 'The party with which documents are issued and settlements are kept.',
        purpose:
            'Orders, proforma invoices and payments are issued to it; its balance and limit are kept per counterparty.',
        how: 'Add or remove counterparties on the partner Structure tab; documents always name the counterparty.',
    },
    site: {
        name: 'Site',
        short: 'A physical place of activity, delivery, sale or consumption.',
        purpose:
            'It tells where goods are delivered or sold and where a territory manager should go.',
        how: 'Add sites on the partner Sites tab; every site belongs to one partner.',
    },
    portalUser: {
        name: 'Portal user',
        short: 'An account with explicitly allowed access to a counterparty.',
        purpose: 'It lets a person place orders for the counterparty in the client portal.',
        how: 'Manage portal users on the partner Portal access tab.',
    },
    portalAccess: {
        name: 'Portal access',
        short: 'The right of a counterparty to sign in to the portal, held by a portal user; it needs a current partner.',
        purpose: 'It switches the client portal on for a counterparty.',
        how: 'Grant or revoke access on the partner Portal access tab; a current partner is required.',
    },
    commercialOverview: {
        name: 'Commercial terms',
        short: 'The place where all conditions we give partners are kept: special terms, retro bonuses, mass programs and marketing activities.',
        purpose: 'Use it to see what needs attention and to jump to the right register.',
        how: 'Open a tab to work with one kind of terms; the counters point to what waits for a decision.',
    },
    specialTerms: {
        name: 'Special terms',
        short: 'An individual discount or price for a partner or a group of customers, agreed outside the price list.',
        purpose:
            'It lets sales give a better price for a clear reason, with an approval and an end date.',
        how: 'Create the terms from a partner, choose the benefit and the period, send them for approval; after approval they apply to new orders until they end.',
    },
    rebateAgreement: {
        name: 'Retro bonus',
        short: 'A reward for a partner who reaches a purchase goal over a period.',
        purpose:
            'It motivates growth: the bonus is counted from the turnover and paid after each settlement.',
        how: 'Create an agreement for one partner, set the scale and the period; follow the progress on the partner card; settlements are made at the end of every interval.',
    },
    rebateProgram: {
        name: 'Mass program',
        short: 'A retro bonus offered to many partners at once on the same scale.',
        purpose: 'It saves work when one rule fits a whole group of partners.',
        how: 'Define the scale, the period and who may take part; partners who match join the program and are settled like agreements.',
    },
    rebateSettlement: {
        name: 'Retro bonus settlement',
        short: 'The calculation of a bonus for a finished interval: the turnover, the rate reached and the amount to pay.',
        purpose: 'It is the document the bonus is confirmed and paid by.',
        how: 'Check the basis and the amounts per recipient, then send it for approval; a confirmed settlement cannot be changed.',
    },
    marketingActivity: {
        name: 'Marketing activity',
        short: 'A time-limited discount offer for a set of products or customers.',
        purpose:
            'It supports a campaign: the discount applies to new orders while the activity runs.',
        how: 'Set the products, the discount and the dates, then send it for approval; the activity ends by itself on the end date.',
    },
    mechanismTemplate: {
        name: 'Template',
        short: 'A ready set of rules for a kind of commercial terms: which documents, mechanics and approvals it needs.',
        purpose: 'It keeps terms of one kind uniform and saves typing.',
        how: 'Pick a template when you create terms; change a template only through a new version, old terms keep their version.',
    },
};
