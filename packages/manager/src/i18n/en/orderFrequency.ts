export default {
    title: 'Order frequency and average order, last 12 months',
    columns: {
        customer: 'Customer',
        orders: 'Orders',
        amount: 'Order amount',
        average: 'Average order',
        median: 'Median between order days',
    },
    days: '{count} days',
    notEnough: 'Not enough orders',
    unnamed: 'Customer outside your visibility',
    cut: 'Only the top {shown} customers by number of orders are listed.',
    empty: 'No orders in this period.',
    unresolved: 'Currencies that could not be identified are not shown: {list}.',
    caption:
        'Figures are orders (all orders that are not cancelled), not sales documents. Each currency is its own figure; days between order days count several orders on one day as one.',
    state: {
        NOT_CONFIGURED: 'Order analytics is not connected on this environment.',
        TOO_LARGE: 'Too many customers for one read; narrow your visibility.',
        UNAVAILABLE: 'Order analytics does not answer now. Try again later.',
    },
};
