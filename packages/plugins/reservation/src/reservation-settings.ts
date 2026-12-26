import { Inject, Injectable } from '@nestjs/common';

import {
    DEFAULT_CANCEL_WARNING_DAYS,
    DEFAULT_END_REMINDER_DAYS,
    DEFAULT_EXPORT_DATA_WAIT_DAYS,
    DEFAULT_PREPAID_RELEASE_AFTER_END_DAYS,
    DEFAULT_PENDING_EXTENSION_GRACE_DAYS,
    DEFAULT_REJECTED_ORDER_RELEASE_DAYS,
    DEFAULT_RESERVATION_DAYS,
    DEFAULT_SOFT_RESERVATION_MINUTES,
    RESERVATION_PLUGIN_OPTIONS,
} from './types';
import type { ReservationPluginOptions } from './types';

@Injectable()
export class ReservationSettings {
    constructor(@Inject(RESERVATION_PLUGIN_OPTIONS) private options: ReservationPluginOptions) {}

    defaultReservationDays(): number {
        return this.options.defaultReservationDays ?? DEFAULT_RESERVATION_DAYS;
    }

    rejectedOrderReleaseDays(): number {
        return this.options.rejectedOrderReleaseDays ?? DEFAULT_REJECTED_ORDER_RELEASE_DAYS;
    }

    pendingExtensionGraceDays(): number {
        return this.options.pendingExtensionGraceDays ?? DEFAULT_PENDING_EXTENSION_GRACE_DAYS;
    }

    endReminderDays(): number {
        return this.options.endReminderDays ?? DEFAULT_END_REMINDER_DAYS;
    }

    prepaidReleaseAfterEndDays(): number {
        return this.options.prepaidReleaseAfterEndDays ?? DEFAULT_PREPAID_RELEASE_AFTER_END_DAYS;
    }

    softReservationMinutes(): number {
        return this.options.softReservationMinutes ?? DEFAULT_SOFT_RESERVATION_MINUTES;
    }

    exportDataMissingWaitDays(): number {
        return this.options.exportDataMissingWaitDays ?? DEFAULT_EXPORT_DATA_WAIT_DAYS;
    }

    cancelWarningDays(): number {
        return this.options.cancelWarningDays ?? DEFAULT_CANCEL_WARNING_DAYS;
    }
}
