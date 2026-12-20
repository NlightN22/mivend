export default {
    back: 'Back to the list',
    title: {
        compatibility: 'Compatibility rules',
        limit: 'Limits',
    },
    hint: {
        compatibility:
            'How discounts from different price steps combine. The default rule is "Maximum benefit": the largest discount applies. A published rule replaces it within its own scope.',
        limit: 'Limits on commercial benefits. Approval thresholds are not set here: they belong to the approval service.',
    },
    card: {
        compatibility: 'Compatibility rule',
        limit: 'Limit',
    },
    create: {
        compatibility: 'New compatibility rule',
        limit: 'New limit',
    },
    searchPlaceholder: 'Search by name or number',
    empty: 'No rules yet.',
    loadFailedTitle: 'Could not load',
    loadFailedMessage: 'Try again in a moment.',
    version: 'Version {n}',
    view: {
        all: 'All',
        draft: 'Drafts',
        published: 'Published',
        retired: 'Retired',
    },
    status: {
        draft: 'Draft',
        published: 'Published',
        retired: 'Retired',
    },
    enforcement: {
        applied: 'Used in prices',
        'not-applied': 'Not used in prices',
    },
    help: {
        ask: 'What are "{name}"?',
    },
    enforcementNote: {
        applied:
            'A published version is taken into account in automatic price calculation for the catalogue, cart and order while its period lasts. Manual price changes are not affected. The quantity discount scale shown on product pages is not adjusted.',
        notApplied:
            'This setting is only recorded: the price calculation and order checks do not apply it yet.',
    },
    column: {
        number: 'Number',
        name: 'Name',
        status: 'Status',
        enforcement: 'Effect',
        version: 'Version',
        validFrom: 'From',
        validTo: 'To',
    },
    field: {
        name: 'Name',
        validFrom: 'Valid from',
        validTo: 'Valid to',
        period: 'Period',
        precedence: 'Precedence',
        customers: 'Customers',
        products: 'Products',
        mode: 'Mode',
        type: 'Limit type',
        stepOrder: 'Order of steps',
        steps: 'Steps',
        capPercent: 'Discount cap, %',
        percent: 'Percent, %',
        amount: 'Amount',
        count: 'Number of applications',
        onExhaustion: 'When the limit is used up',
        kind: 'Kind',
    },
    form: {
        mode: 'Mode',
        type: 'Limit type',
        stepOrder: 'Order of steps',
        steps: 'Steps',
        capPercent: 'Discount cap, %',
        capPercentOptional: 'Cap on the total discount, % (optional)',
        percent: 'Percent, %',
        amount: 'Amount',
        count: 'Number of applications',
        onExhaustion: 'When the limit is used up',
        customers: 'Customers',
        products: 'Products',
        up: 'Up',
        down: 'Down',
        search: {
            partners: 'Find a partner',
            'counterparty-groups': 'Find a counterparty group',
        },
    },
    locked: {
        partners:
            'Partners cannot be picked: your role lacks the right to view partners (ReadPartners).',
        'counterparty-groups':
            'Counterparty groups cannot be picked: your role lacks the right to view counterparties (ReadCounterparty).',
        'facet-values':
            'Property values cannot be picked: your role lacks the right to view the catalog (ReadCatalog).',
    },
    customerKind: {
        all: 'All customers',
        partners: 'Chosen partners',
        'counterparty-groups': 'Counterparty groups with subgroups',
    },
    productKind: {
        all: 'The whole assortment',
        'facet-values': 'Chosen property values',
    },
    step: {
        'special-terms': 'Special terms',
        marketing: 'Marketing',
        operative: 'Operative',
    },
    mode: {
        'largest-benefit': 'Maximum benefit',
        priority: 'Priority of steps',
        cap: 'Cap on the discount',
        stacking: 'Discounts add up in order',
        exclusive: 'One step only',
        'best-deal': 'Best price for the customer',
        'group-exclusive': 'One of a group of steps',
    },
    modeHint: {
        'largest-benefit': 'The default rule: the largest of the matching discounts applies.',
        priority:
            'The first step in the order that offers a discount wins, even if a later step offers more.',
        cap: 'The winning discount is cut to the cap.',
        stacking:
            'Discounts of the steps apply one after another to the already reduced price: 10% then 5% is 14.5%. A final discount or fixed price applies only if it is cheaper.',
        exclusive: 'Only the chosen step gives a discount.',
        'best-deal': 'The most favourable admissible offer is chosen.',
        'group-exclusive': 'Only one of the chosen steps applies.',
    },
    limitType: {
        'rate-cap': 'Cap on the discount rate',
        'benefit-cap-order': 'Benefit cap per order',
        'benefit-cap-partner': 'Benefit cap per partner',
        'benefit-cap-period': 'Benefit cap per period',
        'total-budget': 'Total budget',
        'application-count': 'Number of applications',
        'min-margin': 'Minimum margin',
    },
    exhaustion: {
        block: 'Block',
        approval: 'Send for approval',
        'stop-benefit': 'Stop giving the benefit',
        'forecast-only': 'Keep as a forecast only',
    },
    actions: {
        saveDraft: 'Save draft',
        cancel: 'Cancel',
        editDraft: 'Edit draft',
        newVersion: 'New version',
        publish: 'Publish',
        retire: 'Retire',
        confirm: 'Confirm',
    },
    confirm: {
        publish:
            'Publish the draft? It replaces the published version at once, also when its period starts later. A published version cannot be changed.',
        retire: 'Retire the published version? It stops working at once.',
    },
    issue: {
        required: 'choose a value',
        date: 'enter a date',
        'before-start': 'ends before it starts',
        whole: 'enter a whole number',
        percent: 'enter a number from 0 to 100',
        'all-steps-once': 'list every step once',
        'one-step': 'choose one step',
        'two-steps': 'choose at least two steps',
        choose: 'choose at least one',
        unknown: 'a chosen entry no longer exists',
    },
    error: {
        INVALID: 'The draft was not saved. Check the fields:',
        STALE: 'Someone else changed this policy. Reload the page.',
        SCOPE_REFUSED:
            'The draft was not saved. Some chosen entries of the scope are not available to your role.',
        PERIOD_OVER: 'The period is already over.',
        generic: 'The action failed. Reload the page and try again.',
    },
};
