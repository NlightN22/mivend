export default {
    kg: 'kg',
    partners: 'partners',
    pointsUnit: 'points',
    weightDefinition:
        'Kilograms of shipped goods net of returns, from the sold weight of the sale lines. Plan it on the sales basis in a territory plan; choose a brand or product group set to plan a brand.',
    unit: {
        label: 'Unit',
        money: 'Money',
        count: 'Number of active partners',
        weight_kg: 'Weight, kg (sold, sales basis)',
    },
    definition:
        'Counts partners with a positive shipment net of returns (no VAT, no services) in a calendar month. Planned on department, head and manager lines; the company gets one figure, the sum of its territories (a partner belongs to one territory); added up the hierarchy inside one KPI, never across brands or months.',
    threshold: {
        label: 'Amount threshold',
        hint: 'Empty: any positive net shipment makes a partner active.',
        line: 'Threshold {amount}',
        any: 'Any positive net shipment',
    },
    params: {
        countingUnit: 'Counted unit',
        'delivery-point': 'Delivery point',
        partner: 'Partner',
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
    badValue: 'Enter a whole number of partners.',
    territoryOnly: 'KPIs counting active partners can be planned in territory plans only.',
    customersNote:
        'These partners form the total base. A KPI counting active partners has no targets per partner.',
    fact: {
        pointsBase: 'of {base} delivery points',
        base: 'of {base} partners',
        coverage: 'coverage {value}',
        month: 'Month {month}',
        series: 'By month',
    },
    split: {
        label: 'Split by',
        none: 'No split',
        by: { brand: 'Brand', productCategory: 'Category', manager: 'Manager' },
        missing: { brand: 'No brand', productCategory: 'No category', manager: 'No manager' },
        customers: 'Active partners',
        empty: 'No active partners in this month.',
        failed: 'Could not load the split.',
        overlap:
            'A partner can be active in several values, so the rows do not add up to the total.',
    },
};
