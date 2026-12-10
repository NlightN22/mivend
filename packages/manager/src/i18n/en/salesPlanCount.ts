export default {
    unit: { label: 'Unit', money: 'Money', count: 'Number of active counterparties' },
    definition:
        'Counts counterparties with a positive shipment net of returns (no VAT, no services) in a calendar month. Planned in territory plans only, on department, head and manager lines; never summed.',
    threshold: {
        label: 'Amount threshold',
        hint: 'Empty: any positive net shipment makes a counterparty active.',
        line: 'Threshold {amount}',
        any: 'Any positive net shipment',
    },
    params: {
        countingUnit: 'Counted unit',
        'delivery-point': 'Delivery point',
        counterparty: 'Counterparty',
        window: 'Window',
        calendarMonth: 'Calendar month',
    },
    points: {
        noteTitle: 'Address history',
        note: 'Delivery points come from the address history the ERP has, which covers only part of the sales (about 12%). Sales without an address count as one unit per counterparty, so the base is the active points now plus one unit per counterparty.',
    },
    totalBase: 'Total base',
    totalBasePoints: 'Total base (points)',
    coverage: 'Planned coverage',
    aboveBase: 'Above the total base of {base}',
    badValue: 'Enter a whole number of counterparties.',
    territoryOnly: 'KPIs counting active counterparties can be planned in territory plans only.',
    customersNote:
        'These counterparties form the total base. A KPI counting active counterparties has no targets per counterparty.',
    fact: {
        pointsBase: 'of {base} delivery points',
        base: 'of {base} counterparties',
        coverage: 'coverage {value}',
        month: 'Month {month}',
        series: 'By month',
    },
    split: {
        label: 'Split by',
        none: 'No split',
        by: { brand: 'Brand', productCategory: 'Category', manager: 'Manager' },
        missing: { brand: 'No brand', productCategory: 'No category', manager: 'No manager' },
        customers: 'Active counterparties',
        empty: 'No active counterparties in this month.',
        failed: 'Could not load the split.',
        overlap:
            'A counterparty can be active in several values, so the rows do not add up to the total.',
    },
};
