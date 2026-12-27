export default {
    title: 'Readiness to place an order',
    ready: 'Ready to place an order.',
    readyWithWarnings: 'An order can be placed, but check the points below.',
    notReady: 'An order cannot be placed yet. Fix the points below.',
    checking: 'Checking readiness…',
    checkFailed: 'Could not check readiness. Try again.',
    unknown: 'Unrecognised check: {code}',
    errors: 'Blocks the order',
    warnings: 'Worth fixing',
    codes: {
        'counterparty-inactive': 'The counterparty is not active.',
        'counterparty-without-erp-id':
            'The counterparty has not been received from the accounting system yet.',
        'no-usable-contract': 'The counterparty has no contract an order can be placed under.',
        'contract-without-organization': 'The contract has no selling organization.',
        'trading-point-invalid': 'The chosen trading point does not belong to this counterparty.',
        'missing-inn': 'The tax id is not filled in.',
        'missing-legal-name': 'The legal name is not filled in.',
        'missing-legal-address': 'The legal address is not filled in.',
        'contract-without-price-type':
            'The contract has no price type (prices follow the partner price type).',
        'price-type-inactive':
            'The price type of the contract is not active (prices follow the partner price type).',
        'no-partner': 'The counterparty is not linked to a partner.',
        'no-trading-point':
            'The counterparty has no trading point, so delivery details will be empty.',
    },
};
