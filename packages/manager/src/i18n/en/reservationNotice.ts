export default {
    refused: {
        title: 'The order could not be reserved',
        message: 'Order {order}: {reason}.',
    },
    pointExpired: {
        title: 'Order waiting for a delivery point confirmation has expired',
        message:
            'Order {order} passed its validity period while its delivery point is unconfirmed and cannot be cancelled automatically ({reason}).',
        reason: {
            'left-to-erp': 'the order is registered in the ERP and is left to it',
            paid: 'the order has a settled payment',
            'in-progress': 'the order is already being processed',
            shipped: 'the order has been shipped',
            'registration-rejected': 'the ERP rejected the order registration',
            refused: 'the cancel flow refused it',
        },
    },
};
