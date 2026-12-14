const orderPriceSummary = {
    title: 'Price by step',
    before: 'Price before benefits',
    specialTerms: 'Special terms',
    promotion: 'Promotion',
    operative: 'Operative discount',
    total: 'Goods total',
    unknown: 'Unknown',
    markup: 'markup',
    atConfirmation: 'Steps come from the price decision stored when the order was confirmed.',
    gap: {
        missing:
            'Some positions have no stored price decision. It is recorded when the order is confirmed.',
        changed: 'The order changed after confirmation, so the sums by step are not available.',
        manual: 'The order has a manual price. Its operative discount is counted from the price before the manual discount; how that price was formed is not stored.',
    },
    failed: 'Could not load the price decisions',
    breakdown: 'Price breakdown',
    breakdownTitle: 'Price breakdown by position',
    position: 'Position',
    close: 'Close',
};

export default orderPriceSummary;
