import { describe, expect, it } from 'vitest';
import { expectLinkKinds } from '../fixtures/link-kinds';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import {
    buildBlockedBody,
    buildContractTermCloseBody,
    buildExpiryBody,
    contractTermKey,
    type ContractTermFacts,
} from '../../contract-term/contract-term-body';
import { ContractTermCloseHandler } from '../../contract-term/contract-term-close.handler';
import { decideTermTask, type TermTaskState } from '../../contract-term/contract-term-plan';
import {
    reminderStage,
    wantedTask,
    type ContractTermRow,
    type WantedTask,
} from '../../contract-term/contract-term-state';
import { actionTaskViolations } from '../../request-contract/request-contract';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const DAYS = [7, 14];
const contract: ContractTermRow = {
    live: true,
    finishedOn: null,
    autoRenewal: false,
    renewalNoticeDays: null,
    validTo: '2026-12-31',
    closeBlockers: null,
};
const facts: ContractTermFacts = {
    contractId: 5,
    counterpartyId: 9,
    contractUuid: UUID,
    contractNumber: '3',
    counterpartyErpId: 'customer-123',
    counterpartyName: 'Customer 123',
    partnerUuid: null,
    partnerNumber: null,
    partnerName: null,
    ownerErpId: 'manager-1',
};
const head = { sourceId: 'mivend', businessKey: 'k', revision: 1, ownerErpId: 'manager-1' };
const expiry = (row: Partial<ContractTermRow>, today: string): WantedTask | null =>
    wantedTask('contract.expiry', { ...contract, ...row }, today, DAYS);

describe('contract term rules', () => {
    it('takes the smallest reached threshold', () => {
        expect([15, 14, 8, 7, 0].map(days => reminderStage(days, DAYS))).toEqual([
            null,
            14,
            14,
            7,
            7,
        ]);
    });

    it('counts an auto-renewal from the refusal day and stops after it', () => {
        const auto = { autoRenewal: true, renewalNoticeDays: 30 };
        expect(expiry(auto, '2026-11-20')).toMatchObject({
            stage: 14,
            state: { mode: 'auto-renewal', deadline: '2026-12-01', daysLeft: 11 },
        });
        expect(expiry(auto, '2026-12-02')).toBeNull();
    });

    it.each([{ live: false }, { finishedOn: '2026-12-31' }, { validTo: null }])(
        'wants no reminder for %o',
        row => expect(expiry(row, '2026-12-20')).toBeNull(),
    );

    it('wants the blocked task only for an ended contract the closer left open', () => {
        const row = { ...contract, closeBlockers: ['open-documents', 'open-debt'] as const };
        const wanted = (today: string, autoRenewal = false): WantedTask | null =>
            wantedTask(
                'contract.closing-blocked',
                { ...row, autoRenewal, closeBlockers: [...row.closeBlockers] },
                today,
                DAYS,
            );
        expect(wanted('2026-12-31')).toBeNull();
        expect(wanted('2027-01-01', true)).toBeNull();
        expect(wanted('2027-01-01')).toMatchObject({ contentKey: 'open-debt,open-documents' });
    });

    const task: TermTaskState = {
        status: 'open',
        closedOutcome: null,
        endDate: '2026-12-31',
        contentKey: 'no-renewal|2026-12-31|14',
        sendStatus: 'idle',
        pendingCloses: false,
        untried: false,
        rejected: false,
        plannerRequeues: 0,
        failedForMs: 0,
    };

    it('raises the revision on a new threshold and keeps a task outside every threshold', () => {
        expect(decideTermTask(task, null, expiry({}, '2026-12-18'))).toBe('skip');
        expect(decideTermTask(task, null, expiry({}, '2026-12-25'))).toBe('update');
        expect(decideTermTask(task, null, expiry({}, '2026-12-01'))).toBe('update');
        expect(decideTermTask(null, null, expiry({}, '2026-12-01'))).toBe('skip');
    });

    it('closes the task of a changed or gone term', () => {
        expect(decideTermTask(task, null, null)).toBe('close');
        expect(decideTermTask(task, null, expiry({ validTo: '2027-12-31' }, '2026-12-20'))).toBe(
            'close',
        );
    });

    it('reopens a term only after this system withdrew the task', () => {
        const wanted = expiry({}, '2026-12-25');
        const closed = (closedOutcome: string): TermTaskState => ({
            ...task,
            status: 'closed' as const,
            closedOutcome,
        });
        expect(decideTermTask(null, closed('completed'), wanted)).toBe('skip');
        expect(decideTermTask(null, closed('not-needed'), wanted)).toBe('skip');
        expect(decideTermTask(null, closed('auto-closed'), wanted)).toBe('open');
    });

    it('gives the two kinds and every later episode their own business key', () => {
        expect(contractTermKey('contract.expiry', UUID, '2026-12-31', 0)).toBe(
            `${UUID}:2026-12-31`,
        );
        expect(contractTermKey('contract.closing-blocked', UUID, '2026-12-31', 0)).toBe(
            `${UUID}:2026-12-31:blocked`,
        );
        expect(contractTermKey('contract.expiry', UUID, '2026-12-31', 1)).toBe(
            `${UUID}:2026-12-31:2`,
        );
    });
});

describe('contract term task bodies', () => {
    const url = 'https://manager.example.com';
    const wanted = expiry({ autoRenewal: true, renewalNoticeDays: 10 }, '2026-12-15');

    it('satisfy the published contract', () => {
        if (wanted?.kind !== 'contract.expiry') throw new Error('no expiry task');
        const bodies = [
            buildExpiryBody(head, url, facts, wanted.state),
            buildBlockedBody(head, url, facts, '2026-12-31', [
                'open-debt',
                'open-documents',
                'open-rebate-agreement',
                'open-special-terms',
                'open-limit-change',
            ]),
            buildContractTermCloseBody('contract.expiry', head),
            buildContractTermCloseBody('contract.closing-blocked', head),
        ];
        for (const body of bodies) expect(actionTaskViolations(body)).toEqual([]);
        expect(bodies[0].contractExpiry).toMatchObject({
            lastRefusalDate: '2026-12-21',
            endDate: '2026-12-31',
            daysLeft: 6,
        });
    });

    it('are refused without their payload or with the other kind', () => {
        const bare = { ...buildContractTermCloseBody('contract.expiry', head), closed: undefined };
        expect(actionTaskViolations(JSON.parse(JSON.stringify(bare)))).not.toEqual([]);
        expect(
            actionTaskViolations({
                ...buildContractTermCloseBody('contract.expiry', head),
                contractClosingBlocked: buildBlockedBody(head, url, facts, '2026-12-31', [
                    'open-debt',
                ]).contractClosingBlocked,
            }),
        ).not.toEqual([]);
    });
});

describe('contract term closed events', () => {
    const noDatabase = new Proxy(
        {},
        {
            get() {
                throw new Error('the handler touched the database');
            },
        },
    ) as unknown as TransactionalConnection;

    it('leaves the other kinds alone', async () => {
        const value = JSON.stringify({
            eventType: 'action-task.closed',
            payload: { kind: 'partner.followup', businessKey: 'k', outcome: 'not-needed' },
        });
        const handler = new ContractTermCloseHandler(noDatabase);
        expect(await handler.tryHandle({} as RequestContext, value)).toBeNull();
    });
});

describe('Work 7.0.0 links (contract.expiry, contract.closing-blocked)', () => {
    it('names the counterparty and the contract', () => {
        const state = {
            mode: 'no-renewal' as const,
            endDate: '2027-01-01',
            deadline: '2027-01-01',
            daysLeft: 7,
        };
        expectLinkKinds(buildExpiryBody(head, 'https://manager.example.com', facts, state), [
            'counterparty',
            'contract',
            'document',
        ]);
        expectLinkKinds(
            buildBlockedBody(head, 'https://manager.example.com', facts, '2027-01-01', []),
            ['counterparty', 'contract', 'document'],
        );
    });
});
