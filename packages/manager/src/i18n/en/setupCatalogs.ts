export default {
    metrics: {
        title: 'Metrics',
        hint: 'What a retro bonus can be measured by. A published template may name only a calculated metric; the others are not accrued yet.',
        searchPlaceholder: 'Search by name',
        calculated: 'Calculated',
        notCalculated: 'Not calculated',
        columns: {
            name: 'Metric',
            state: 'State',
            templates: 'Templates',
        },
    },
    calculation: {
        title: 'Calculation and publication',
        hint: 'The values that retro bonus templates choose from when a document is calculated and settled. View only.',
        searchPlaceholder: 'Search by name',
        publicationNote:
            'Publication parameters have no catalogue of their own yet: a template is published with its version, and the rest follows its status.',
        columns: {
            name: 'Value',
            kindLabel: 'Parameter',
        },
        kind: {
            interval: 'Settlement interval',
            goalKind: 'Goal kind',
            budgetPolicy: 'Budget policy',
            joiningMode: 'Joining mode',
        },
    },
    financial: {
        title: 'Financial policy',
        hint: 'The financial limits of commercial terms are kept as limits in the Limits tab.',
        emptyTitle: 'No separate financial policy yet',
        emptyMessage:
            'The price floor and the rebate reserve are computed from the data of the terms themselves, not from a setting, so there is nothing to show here. Nothing here is read into approvals. Limits are in the Limits tab.',
    },
};
