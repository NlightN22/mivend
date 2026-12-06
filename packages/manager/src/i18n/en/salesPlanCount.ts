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
        counterparty: 'Counterparty',
        window: 'Window',
        calendarMonth: 'Calendar month',
    },
    totalBase: 'Total base',
    coverage: 'Planned coverage',
    aboveBase: 'Above the total base of {base}',
    badValue: 'Enter a whole number of customers.',
    territoryOnly: 'KPIs counting active customers can be planned in territory plans only.',
    customersNote:
        'These customers form the total base. A KPI counting active customers has no targets per customer.',
    fact: {
        base: 'of {base} customers',
        coverage: 'coverage {value}',
        month: 'Month {month}',
        series: 'By month',
    },
};
