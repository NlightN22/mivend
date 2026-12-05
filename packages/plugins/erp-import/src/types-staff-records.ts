// Links a staff login to its ERP user, as the ERP user stream does.
export interface ErpUserRecord {
    erpId: string;
    email: string;
    fullName?: string | null;
}

// The effect of an approved manual reservation term, for contours with no approvals service.
export interface ApprovedReservationTermRecord {
    orderCode: string;
    days: number;
}
