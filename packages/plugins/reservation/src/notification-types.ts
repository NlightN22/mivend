export const RESERVATION_NOTIFICATION_TYPES = {
    intervention: 'reservation-intervention',
    erpOwned: 'reservation-erp-owned',
    rejectedRelease: 'reservation-rejected-release',
    reconciliation: 'reservation-reconciliation',
    orderCancellation: 'order-cancellation',
    endingDigest: 'reservation-ending-digest',
    overdueDigest: 'reservation-overdue-digest',
    prepaidReleaseDigest: 'reservation-prepaid-release-digest',
    customerReleased: 'reservation-released',
    reserveRefused: 'reservation-refused',
    cancelWarning: 'order-cancel-warning',
} as const;
