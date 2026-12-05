import { OrderManagerService } from './order-manager.service';
import { PrepaidReleaseService } from './prepaid-release.service';
import { ReservationDigestService } from './reservation-digest.service';
import { ReservationReminderLedger } from './reservation-reminder.ledger';
import { ReservationReminderService } from './reservation-reminder.service';

export const reservationReminderProviders = [
    OrderManagerService,
    PrepaidReleaseService,
    ReservationDigestService,
    ReservationReminderLedger,
    ReservationReminderService,
];
