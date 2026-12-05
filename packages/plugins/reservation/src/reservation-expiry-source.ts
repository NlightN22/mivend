import type { Reservation } from './entities/reservation.entity';

// The end date is part of the key, so a lengthened reserve is announced again when its new end passes.
export const expirySourceId = (row: Reservation): string =>
    `${String(row.id)}:${row.expiresAt.getTime()}`;
