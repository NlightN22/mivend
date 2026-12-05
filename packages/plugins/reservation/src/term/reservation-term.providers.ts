import { OrderConfirmabilityService } from '../order-confirmability.service';
import { ReservationEndsService } from './reservation-ends.service';
import { ReservationTermApplyService } from './reservation-term-apply.service';
import { ReservationTermReleaseService } from './reservation-term-release.service';
import { ReservationTermRequestPort } from './reservation-term-request.port';
import { ReservationTermService } from './reservation-term.service';

export const reservationTermProviders = [
    ReservationTermRequestPort,
    ReservationTermService,
    ReservationTermApplyService,
    ReservationTermReleaseService,
    ReservationEndsService,
    OrderConfirmabilityService,
];
