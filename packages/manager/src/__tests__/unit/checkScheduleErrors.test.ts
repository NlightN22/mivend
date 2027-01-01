import { describe, expect, it } from 'vitest';
import { AdminApiError } from '../../api/client';
import {
    CHECK_SCHEDULE_ERROR_KEYS,
    checkScheduleErrorMessage,
} from '../../api/checkScheduleErrors';
import { i18n } from '../../i18n';
import en from '../../i18n/en/settingsSystem';
import ru from '../../i18n/ru/settingsSystem';

function lookup(tree: unknown, key: string): unknown {
    return key
        .split('.')
        .slice(1)
        .reduce<unknown>(
            (node, part) => (node as Record<string, unknown> | undefined)?.[part],
            tree,
        );
}

const translate = (key: string): string => i18n.global.t(key);

describe('checkScheduleErrorMessage', () => {
    it('translates the stable codes and keeps the server text for an unknown one', () => {
        const refused = new AdminApiError('x', { code: 'CHECK_SCHEDULE_HARD_CONTROL' });
        expect(checkScheduleErrorMessage(refused, translate)).not.toBe('x');
        expect(
            checkScheduleErrorMessage(
                new AdminApiError('server text', { code: 'OTHER' }),
                translate,
            ),
        ).toBe('server text');
    });

    it('every mapped key exists in both languages', () => {
        for (const key of CHECK_SCHEDULE_ERROR_KEYS) {
            expect(typeof lookup(en, key), key).toBe('string');
            expect(typeof lookup(ru, key), key).toBe('string');
        }
    });
});
