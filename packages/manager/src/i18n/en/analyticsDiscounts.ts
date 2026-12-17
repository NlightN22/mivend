export default {
    searchPlaceholder: 'Search by name…',
    notSpecified: 'Not specified',
    withoutPartner: 'Without a partner',
    total: 'Total',
    dimension: 'Breakdown',
    dimensions: { BRAND: 'Manufacturer', COUNTERPARTY: 'Counterparty', PARTNER: 'Partner' },
    columns: {
        title: 'Name',
        revenueNet: 'Net revenue',
        discount: 'Discounts',
        discountShare: 'Discounts, % of list revenue',
        retroBonus: 'Retro bonus',
        retroBonusShare: 'Retro bonus, % of revenue',
    },
    filters: {
        customer: 'Counterparty',
        manufacturer: 'Manufacturer',
        partner: 'Partner',
    },
    basis: 'Net revenue without VAT, net of returns, by document date. The retro bonus share is a percent of net revenue; the discount share is a percent of list revenue (net revenue plus discounts); the total row is the sum of the rows below the filters.',
    revenueNote:
        'Revenue here is net revenue from the analytics service and excludes sales corrections, so it can differ from the Sales report.',
    discountsNotConfigured: 'The discount columns appear when the discounts data is connected.',
    discountsUnavailable: 'Discounts could not be loaded right now; the other columns are shown.',
    otherCurrency:
        '{count} rows in another currency are left out: they carry no retro bonus and are never added to the others.',
    timedOut:
        'The discounts took too long to calculate, so the discount columns are empty. Narrow the period or the filters and try again.',
    linesUnknown:
        '{count} sales lines have no derivable discount; they are counted in the revenue but not in the discounts.',
    limited: 'Only the counterparties you can see are included.',
    empty: 'No sales in this period.',
    invalidPeriod: 'The end date is before the start date.',
    loadFailedTitle: 'Could not load the report',
    loadFailedMessage: 'Check the connection and try again.',
    states: {
        NOT_CONFIGURED: 'The analytics service is not configured on this server.',
        TOO_LARGE:
            'There are too many counterparties or rows to calculate this. Narrow the filters or the period.',
        UNAVAILABLE: 'The analytics service is not available right now. Try again later.',
    },
};
