import { describe, expect, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';

const LIST = `query { notificationTypeSettings { id code enabledFrom } }`;
const SET = `mutation($code: String!, $enabledFrom: String) {
    setNotificationTypeEnabledFrom(code: $code, enabledFrom: $enabledFrom) { code enabledFrom } }`;

describe('notification type settings (native settings permissions)', () => {
    it('a role without settings permissions can neither read nor change the dates', async () => {
        const token = await staffToken('manager-a');

        const read = await admin(token, LIST);
        const write = await admin(token, SET, { code: 'territory.unassigned', enabledFrom: null });

        expect(read.errors.join(' ')).toMatch(DENIED);
        expect(write.errors.join(' ')).toMatch(DENIED);
    });

    it('the superadmin reads the list, and the server refuses a bad day and an unknown type', async () => {
        const token = await staffToken('superadmin');

        const listed = await admin(token, LIST);
        const badDay = await admin(token, SET, {
            code: 'territory.unassigned',
            enabledFrom: '2026-02-30',
        });
        const unknown = await admin(token, SET, {
            code: 'no-such-type',
            enabledFrom: '2026-12-01',
        });

        expect(listed.errors).toEqual([]);
        expect(badDay.errors.join(' ')).toMatch(/calendar day/);
        expect(unknown.errors.join(' ')).toMatch(/NotificationTypeSetting|not found|No /i);
    });
});
