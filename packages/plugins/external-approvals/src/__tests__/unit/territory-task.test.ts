import type { UnassignedFeedItem as FeedItem } from '@mivend/plugin-territories';
import { describe, expect, it } from 'vitest';

import {
    MAX_TASK_ITEMS,
    buildTerritoryTaskBody,
    contentHash,
    idempotencyKeyOf,
    partnerLabel,
    toTaskItems,
} from '../../territory-task/territory-task-body';
import { parseClosed } from '../../territory-task/territory-task-close.handler';
import { planSubject } from '../../territory-task/territory-task-plan';
import type { EpisodeState } from '../../territory-task/territory-task-plan';
import {
    mapTaskResponse,
    planRecord,
    type ClaimedEpisode,
} from '../../territory-task/territory-task-response';

const open = (over: Partial<EpisodeState> = {}): EpisodeState => ({
    episode: 1,
    status: 'open',
    revision: 2,
    ackedHash: 'h1',
    sendStatus: 'idle',
    ...over,
});

describe('planSubject', () => {
    it('opens the first episode at revision 1', () => {
        expect(planSubject(null, 3, 'h')).toEqual({
            kind: 'new-episode',
            episode: 1,
            revision: 1,
        });
    });
    it('reports nothing for an empty list without an open episode', () => {
        expect(planSubject(null, 0, 'h').kind).toBe('skip');
        expect(planSubject(open({ status: 'closed' }), 0, 'h').kind).toBe('skip');
    });
    it('starts a new episode after the previous one closed', () => {
        expect(planSubject(open({ status: 'closed', episode: 4 }), 2, 'h')).toMatchObject({
            kind: 'new-episode',
            episode: 5,
        });
    });
    it('does not resend unchanged content', () => {
        expect(planSubject(open(), 2, 'h1')).toEqual({ kind: 'skip', reason: 'unchanged' });
    });
    it('sends the next revision when content changed or the last send failed', () => {
        expect(planSubject(open(), 2, 'h2')).toEqual({
            kind: 'send',
            revision: 3,
            closes: false,
        });
        expect(planSubject(open({ sendStatus: 'failed' }), 2, 'h1')).toMatchObject({
            kind: 'send',
        });
    });
    it('waits while a request is in flight', () => {
        expect(planSubject(open({ sendStatus: 'sent' }), 2, 'h2')).toEqual({
            kind: 'skip',
            reason: 'in-flight',
        });
    });
    it('sends the empty list once to close, or closes locally when never delivered', () => {
        expect(planSubject(open(), 0, 'e')).toEqual({ kind: 'send', revision: 3, closes: true });
        expect(planSubject(open({ ackedHash: null }), 0, 'e')).toEqual({ kind: 'close-local' });
    });
});

describe('body', () => {
    const feed = (n: number): FeedItem[] =>
        Array.from({ length: n }, (_, i) => ({
            partnerId: i + 1,
            partnerUuid: `pt-${i}`,
            partnerNumber: '9000001',
            partnerName: 'x'.repeat(300),
            counterpartiesCount: 2,
            channelUuid: 'ch-1',
            channelName: 'Channel',
            daysWithout: i,
        }));

    it('caps the list and clips names', () => {
        const items = toTaskItems(feed(MAX_TASK_ITEMS + 5));
        expect(items).toHaveLength(MAX_TASK_ITEMS);
        expect(items[0].counterpartyName).toHaveLength(200);
        expect(items[0].counterpartyName.endsWith(' (9000001)')).toBe(true);
    });
    it('keeps the temporary required mapping and adds the real partner fields', () => {
        const [item] = toTaskItems([{ ...feed(1)[0], partnerName: 'Partner A' }]);
        expect(item).toEqual({
            counterpartyId: 'pt-0',
            counterpartyName: 'Partner A (9000001)',
            channelId: 'ch-1',
            channelName: 'Channel',
            daysWithoutTerritory: 0,
            partnerUuid: 'pt-0',
            partnerNumber: '9000001',
            partnerName: 'Partner A',
            counterpartiesCount: 2,
        });
    });
    it('cuts the plain name to 200 and the number to 64, without the number suffix', () => {
        const [item] = toTaskItems([{ ...feed(1)[0], partnerNumber: ` ${'9'.repeat(80)} ` }]);
        expect(item.partnerName).toBe('x'.repeat(200));
        expect(item.partnerNumber).toBe('9'.repeat(64));
    });
    it('omits the counterparties count when it is below 1 and caps it at one million', () => {
        const [zero] = toTaskItems([{ ...feed(1)[0], counterpartiesCount: 0 }]);
        expect(zero).not.toHaveProperty('counterpartiesCount');
        const [big] = toTaskItems([{ ...feed(1)[0], counterpartiesCount: 2_000_000 }]);
        expect(big.counterpartiesCount).toBe(1_000_000);
    });
    it('keeps a long number whole in the label and falls back to it for an empty name', () => {
        expect(partnerLabel('', '9000001')).toBe('9000001 (9000001)');
        expect(partnerLabel('y'.repeat(300), '9'.repeat(150))).toHaveLength(200);
    });
    it('builds the agreed body with an https coverage link', () => {
        const body = buildTerritoryTaskBody({
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
            subject: { kind: 'department', id: 'dept-1' },
            departmentName: 'Department 1',
            episode: 2,
            revision: 3,
            items: toTaskItems(feed(1)),
        });
        expect(body).toMatchObject({
            source: 'mivend',
            kind: 'territory.unassigned',
            businessKey: 'dept-1:2',
            revision: 3,
            department: { id: 'dept-1', name: 'Department 1' },
        });
        expect(body.documentUrl).toBe('https://manager.example.com/territory-coverage');
    });
    it('names a person, not a department, when the task is for a head', () => {
        const body = buildTerritoryTaskBody({
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
            subject: { kind: 'assignee', id: 'head-1' },
            departmentName: null,
            episode: 2,
            revision: 1,
            items: [],
        });
        expect(body).toMatchObject({
            businessKey: 'head-1:2',
            assignee: { system: 'erp', id: 'head-1' },
        });
        expect(body).not.toHaveProperty('department');
    });
    it('omits a non-https link', () => {
        const body = buildTerritoryTaskBody({
            sourceId: 'mivend',
            managerPublicUrl: 'http://manager.example.com',
            subject: { kind: 'department', id: 'd' },
            departmentName: 'D',
            episode: 1,
            revision: 1,
            items: [],
        });
        expect(body.documentUrl).toBeUndefined();
    });
    it('keys are deterministic per episode and revision and the hash follows content', () => {
        expect(idempotencyKeyOf('d:1', 1)).toBe(idempotencyKeyOf('d:1', 1));
        expect(idempotencyKeyOf('d:1', 1)).not.toBe(idempotencyKeyOf('d:1', 2));
        expect(contentHash(toTaskItems(feed(2)))).not.toBe(contentHash(toTaskItems(feed(3))));
    });
});

describe('Work answers', () => {
    const row: ClaimedEpisode = {
        id: 1,
        subjectErpId: 'd',
        taskKind: 'territory.unassigned',
        subjectKind: 'department',
        revision: 2,
        idempotencyKey: 'k',
        pendingBody: {},
        pendingHash: 'hp',
        pendingCloses: false,
        retryCount: 0,
        firstFailedAt: null,
    };
    const now = new Date('2026-12-01T00:00:00Z');

    it('records the hash on success and closes after the empty list', () => {
        const ok = planRecord(row, mapTaskResponse(200, { state: 'open' }), now);
        expect(ok).toMatchObject({
            sendStatus: 'idle',
            status: 'open',
            ackedHash: 'hp',
            sent: true,
        });
        const closed = planRecord({ ...row, pendingCloses: true }, mapTaskResponse(200, {}), now);
        expect(closed).toMatchObject({ status: 'closed', closedOutcome: 'auto-closed' });
    });
    it('closed task with outcome means a new episode', () => {
        const plan = planRecord(row, mapTaskResponse(409, { outcome: 'completed' }), now);
        expect(plan).toMatchObject({ status: 'closed', closedOutcome: 'completed', replan: true });
    });
    it('keeps 400, 413 and plain 409 as failed and visible', () => {
        for (const status of [400, 413, 409]) {
            const plan = planRecord(row, mapTaskResponse(status, { detail: 'bad' }), now);
            expect(plan).toMatchObject({
                sendStatus: 'failed',
                httpStatus: status,
                clearPending: false,
            });
            expect(plan.lastError).toContain(String(status));
        }
    });
    it('retries 503 and gives up after the budget', () => {
        const retry = planRecord(row, mapTaskResponse(503, null), now);
        expect(retry).toMatchObject({ sendStatus: 'queued', retryCount: 1 });
        const old = new Date(now.getTime() - 25 * 60 * 60_000);
        expect(
            planRecord({ ...row, firstFailedAt: old }, mapTaskResponse(503, null), now).sendStatus,
        ).toBe('failed');
    });
});

describe('parseClosed', () => {
    const msg = (payload: Record<string, unknown>, eventType = 'action-task.closed'): string =>
        JSON.stringify({ eventType, payload });
    it('reads a closed territory task', () => {
        expect(
            parseClosed(
                msg({ kind: 'territory.unassigned', businessKey: 'd:1', outcome: 'completed' }),
            ),
        ).toEqual({ businessKey: 'd:1', outcome: 'completed' });
    });
    it('leaves other messages to the other handlers', () => {
        expect(parseClosed(msg({}, 'approval.completed'))).toBeNull();
        expect(parseClosed(msg({ kind: 'other' }))).toBeNull();
        expect(parseClosed('not json')).toBeNull();
    });
    it('rejects an unknown outcome', () => {
        expect(
            parseClosed(msg({ kind: 'territory.unassigned', businessKey: 'd:1', outcome: 'x' })),
        ).toBe('invalid');
    });
});

describe('item link', () => {
    const base = 'https://manager.example.com';
    const item = {
        partnerId: 5,
        partnerUuid: 'pt-5',
        partnerNumber: '9',
        partnerName: 'P',
        counterpartiesCount: 1,
        channelUuid: 'c',
        channelName: 'C',
        daysWithout: 1,
    };
    it('links the partner page', () => {
        expect(toTaskItems([item], base)[0].url).toBe(`${base}/partners/5`);
    });
    it('omits the link without a public manager address', () => {
        expect(toTaskItems([item])[0]).not.toHaveProperty('url');
    });
});
