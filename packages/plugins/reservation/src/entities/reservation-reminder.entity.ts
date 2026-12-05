import { DeepPartial } from '@vendure/common/lib/shared-types';
import { UuidEntity } from 'shared';
import { Column, Entity, Index } from 'typeorm';

import type { ReservationReminderKind } from '../reminders/reservation-reminder.types';

// What a manager or head was told about one reserve and end date; digestDay stays null until it is in a digest.
@Entity('reservation_reminder')
@Index(
    'IDX_reservation_reminder_once',
    ['reservationId', 'kind', 'endsAt', 'recipientAdministratorId'],
    { unique: true },
)
@Index('IDX_reservation_reminder_digest', ['recipientAdministratorId', 'kind', 'digestDay'])
export class ReservationReminder extends UuidEntity {
    constructor(input?: DeepPartial<ReservationReminder>) {
        super(input);
    }

    @Column({ type: 'varchar' })
    reservationId!: string;

    @Column({ type: 'varchar' })
    orderCode!: string;

    @Column({ type: 'varchar' })
    kind!: ReservationReminderKind;

    @Column({ type: 'timestamp' })
    endsAt!: Date;

    @Column({ type: 'varchar' })
    recipientAdministratorId!: string;

    @Column({ type: 'date', nullable: true })
    digestDay!: string | null;
}
