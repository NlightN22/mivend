export const change = (delta: string, percent: string | null): object => ({
    amount: '100.00',
    delta,
    percent,
});
export const card = (over: object = {}): object => ({
    state: 'OK',
    months: ['2026-11-01', '2026-12-01'],
    lineBasis: false,
    partiallyVisible: false,
    unresolvedCurrencies: [],
    currencies: [
        {
            currency: 'RUB',
            series: [{ key: 'total', label: 'Total', values: ['10.00', '0.00'] }],
            tile: {
                amount: '1200.00',
                previous: change('200.00', '20.00'),
                yearAgo: change('1200.00', null),
            },
        },
    ],
    ...over,
});

export const months24 = Array.from({ length: 24 }, (_, i) =>
    new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 10),
);
export const rub = (tile: object | null, months = months24): object => ({
    currency: 'RUB',
    series: [{ key: 'total', label: '', values: months.map(() => '10.00') }],
    tile,
});
