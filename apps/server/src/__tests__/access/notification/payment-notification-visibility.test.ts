import { beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, staff, staffToken } from '../harness/actors';
import {
    COUNTERPARTIES,
    PAYMENT_NOTICE_MARKER,
    STAFF,
    VISIBLE_COUNTERPARTIES,
    paymentNoticeTitle,
    type ActorKey,
} from '../seed/fixture-plan';

const LIST = `query($s: String!) { notifications(options: { search: $s, take: 100 }) {
    totalItems items { id title status } } }`;
const READ = `mutation($id: ID!) { markNotificationRead(id: $id) { id } }`;
const RESOLVE = `mutation($id: ID!) { resolveNotification(id: $id, resolution: "access probe") { id } }`;

interface Row {
    id: string;
    title: string;
    status: string;
}

async function listed(token: string): Promise<{ total: number; rows: Row[] }> {
    const result = await admin<{ notifications: { totalItems: number; items: Row[] } }>(
        token,
        LIST,
        { s: PAYMENT_NOTICE_MARKER },
    );
    expect(result.errors).toEqual([]);
    return { total: result.data!.notifications.totalItems, rows: result.data!.notifications.items };
}

const ALL_TITLES = [
    ...COUNTERPARTIES.map(c => paymentNoticeTitle(c.key)),
    paymentNoticeTitle('unreferenced'),
];

describe.each(STAFF.map(s => s.key))(
    'payment reconciliation notifications for %s (#276)',
    (key: ActorKey) => {
        let token: string;
        let superadminRows: Row[];
        const unscoped = staff(key).scope === 'all';
        const expected = [
            ...VISIBLE_COUNTERPARTIES[key].map(c => paymentNoticeTitle(c)),
            ...(unscoped ? [paymentNoticeTitle('unreferenced')] : []),
        ].sort();
        const hiddenTitles = ALL_TITLES.filter(t => !expected.includes(t));

        beforeAll(async () => {
            token = await staffToken(key);
            superadminRows = (await listed(await staffToken('superadmin'))).rows;
        });

        it('the superadmin sees every notice', () => {
            expect(superadminRows.map(r => r.title).sort()).toEqual([...ALL_TITLES].sort());
        });

        it('lists the notices of the counterparties it sees; an unreferenced one only when unscoped', async () => {
            const own = await listed(token);
            expect(own.rows.map(r => r.title).sort()).toEqual(expected);
            expect(own.total).toBe(own.rows.length);
        });

        if (!unscoped)
            it('cannot mark read or resolve a hidden notice by id', async () => {
                for (const title of hiddenTitles) {
                    const row = superadminRows.find(r => r.title === title)!;
                    for (const mutation of [READ, RESOLVE]) {
                        const result = await admin(token, mutation, { id: row.id });
                        expect(result.errors.join(' '), title).toMatch(DENIED);
                    }
                }
                const after = (await listed(await staffToken('superadmin'))).rows;
                for (const title of hiddenTitles)
                    expect(after.find(r => r.title === title)!.status, title).toBe('unread');
            });
    },
);
