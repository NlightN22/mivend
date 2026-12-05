// Internal technical enum: the three things a manager or head is told about a reserve.
export type ReservationReminderKind = 'ending' | 'overdue' | 'prepaid-released';

export interface ReminderEntry {
    reservationId: string;
    orderCode: string;
    kind: ReservationReminderKind;
    endsAt: Date;
    recipientAdministratorId: string;
}
