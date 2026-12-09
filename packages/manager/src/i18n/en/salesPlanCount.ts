export default {
    unit: { label: 'Unit', money: 'Money', count: 'Number of active customers' },
    definition:
        'Counts counterparties with a positive shipment net of returns (no VAT, no services) in a calendar month. Planned in territory plans only, on department, head and manager lines; never summed.',
    threshold: {
        label: 'Amount threshold',
        hint: 'Empty: any positive net shipment makes a customer active.',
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
        note: 'Delivery points are counted over the address history the ERP has, which covers only part of the sales (about 12%); a counterparty without points counts as one unit. The figure understates the real number of points until the history fills in.',
    },
    totalBase: 'Total base',
    totalBasePoints: 'Total base (points)',
    coverage: 'Planned coverage',
    aboveBase: 'Above the total base of {base}',
    badValue: 'Enter a whole number of customers.',
    territoryOnly: 'KPIs counting active customers can be planned in territory plans only.',
    customersNote:
        'These customers form the total base. A KPI counting active customers has no targets per customer.',
    fact: {
        pointsBase: 'of {base} delivery points',
        base: 'of {base} customers',
        coverage: 'coverage {value}',
        month: 'Month {month}',
        series: 'By month',
    },
    split: {
        label: 'Split by',
        none: 'No split',
        by: { brand: 'Brand', productCategory: 'Category', manager: 'Manager' },
        missing: { brand: 'No brand', productCategory: 'No category', manager: 'No manager' },
        customers: 'Active customers',
        empty: 'No active customers in this month.',
        failed: 'Could not load the split.',
        overlap:
            'A customer can be active in several values, so the rows do not add up to the total.',
    },
};
