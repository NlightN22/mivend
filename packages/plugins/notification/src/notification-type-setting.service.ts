import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { ctxQuery, ctxQueryBounded } from 'shared';

import { NotificationTypeSetting } from './entities/notification-type-setting.entity';
import { isCalendarDay, isEnabledOn, todayIso } from './notification-type-rules';

const TYPES_CEILING = 1_000;

// A plugin that sends a notification type registers its code here and asks isEnabled before it sends.
@Injectable()
export class NotificationTypeSettingService {
    constructor(private readonly connection: TransactionalConnection) {}

    // An existing row, edited by staff or not, is never overwritten.
    async register(ctx: RequestContext, code: string): Promise<void> {
        await ctxQuery(
            this.connection,
            ctx,
            `INSERT INTO notification_type_setting (uuid, code) VALUES ($1, $2) ON CONFLICT (code) DO NOTHING`,
            [randomUUID(), code],
        );
    }

    list(ctx: RequestContext): Promise<NotificationTypeSetting[]> {
        return this.connection
            .getRepository(ctx, NotificationTypeSetting)
            .find({ order: { code: 'ASC' }, take: TYPES_CEILING });
    }

    async isEnabled(ctx: RequestContext, code: string, now: Date = new Date()): Promise<boolean> {
        const rows = await ctxQueryBounded<{ enabledFrom: string | null }>(
            this.connection,
            ctx,
            `SELECT to_char("enabledFrom", 'YYYY-MM-DD') AS "enabledFrom" FROM notification_type_setting WHERE code = $1`,
            [code],
            1,
        );
        return isEnabledOn(rows[0]?.enabledFrom, todayIso(now));
    }

    async setEnabledFrom(
        ctx: RequestContext,
        code: string,
        enabledFrom: string | null,
    ): Promise<NotificationTypeSetting> {
        if (enabledFrom !== null && !isCalendarDay(enabledFrom)) {
            throw new UserInputError('enabledFrom must be a calendar day YYYY-MM-DD or empty');
        }
        const repo = this.connection.getRepository(ctx, NotificationTypeSetting);
        const row = await repo.findOne({ where: { code } });
        if (!row) throw new EntityNotFoundError('NotificationTypeSetting', code);
        row.enabledFrom = enabledFrom;
        return repo.save(row);
    }
}
