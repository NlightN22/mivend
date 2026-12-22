import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    buildPartnerEmptyBody,
    buildPartnerEmptyCloseBody,
    buildPartnerEmptyData,
    dataHash,
    dateNumber,
    nextEpisodeKey,
} from '../../partner-empty/partner-empty-body';
import { planEmptyPartner, type HangFacts } from '../../partner-empty/partner-empty-rules';
import { actionTaskViolations } from '../../request-contract/request-contract';

const NOTHING: HangFacts = {
    agreementNumbers: [],
    commitmentNumbers: [],
    programParticipations: [],
    openBalances: [],
    openSettlements: 0,
    openOrders: 0,
    unpaidProformas: 0,
    portalUsers: 0,
    territoryAssignments: 0,
};
const state = { status: 'active', retired: false, openLinks: 0, managerErpId: 'manager-1' };
const UUID = '7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

describe('empty partner decision', () => {
    it('deactivates when nothing hangs on it', () => {
        expect(planEmptyPartner(state, NOTHING, true).decision).toBe('deactivated');
    });

    it.each<[string, Partial<HangFacts>]>([
        ['agreements', { agreementNumbers: ['A-1'] }],
        ['commitments', { commitmentNumbers: ['C-1'] }],
        ['programs', { programParticipations: ['P-1'] }],
        ['balances', { openBalances: [{ currency: 'RUB', amount: -5 }] }],
        ['settlements', { openSettlements: 1 }],
        ['orders', { openOrders: 1 }],
        ['proforma-invoices', { unpaidProformas: 1 }],
        ['portal-users', { portalUsers: 1 }],
        ['territories', { territoryAssignments: 1 }],
    ])('sends a task when %s hang on it', (name, part) => {
        expect(planEmptyPartner(state, { ...NOTHING, ...part }, true)).toEqual({
            decision: 'task',
            detail: name,
        });
    });

    it('never sends a task after a person closed one, and never deactivates a partner with something attached', () => {
        const plan = planEmptyPartner(state, { ...NOTHING, openOrders: 2 }, false);
        expect(plan.decision).toBe('skipped');
    });

    it('does not send a task without a responsible manager', () => {
        const plan = planEmptyPartner(
            { ...state, managerErpId: null },
            { ...NOTHING, openOrders: 1 },
            true,
        );
        expect(plan).toEqual({ decision: 'skipped', detail: 'no-responsible-manager' });
    });

    it('leaves inactive, retired and linked partners alone', () => {
        expect(planEmptyPartner({ ...state, status: 'inactive' }, null, true).decision).toBe(
            'skipped',
        );
        expect(planEmptyPartner({ ...state, retired: true }, null, true).decision).toBe('skipped');
        expect(planEmptyPartner({ ...state, openLinks: 1 }, NOTHING, true).decision).toBe(
            'has-link',
        );
    });
});

describe('empty partner task body', () => {
    const data = buildPartnerEmptyData({
        partnerUuid: UUID,
        partnerNumber: '10000001',
        partnerName: 'Partner 123',
        reason: 'no-links',
        managerErpId: 'manager-1',
        attached: {
            ...NOTHING,
            agreementNumbers: ['A-1'],
            openBalances: [{ currency: 'RUB', amount: -500 }],
        },
    });
    const body = buildPartnerEmptyBody({
        sourceId: 'mivend',
        businessKey: UUID,
        revision: 20261216,
        data,
    });

    it('is accepted by the contract and carries neither assignee nor department', () => {
        expect(actionTaskViolations(body)).toEqual([]);
        expect(body).not.toHaveProperty('assignee');
        expect(body).not.toHaveProperty('department');
    });

    it('is refused by the contract when an assignee is added', () => {
        expect(
            actionTaskViolations({ ...body, assignee: { system: 'erp', id: 'x' } }).length,
        ).toBeGreaterThan(0);
    });

    it('closes with a closing body that the contract accepts', () => {
        const close = buildPartnerEmptyCloseBody({
            sourceId: 'mivend',
            businessKey: UUID,
            revision: 20261217,
        });
        expect(actionTaskViolations(close)).toEqual([]);
    });

    it('keys the revision by the sweep date and the next episode by the partner uuid and the date', () => {
        expect(dateNumber('2026-12-16')).toBe(20261216);
        expect(nextEpisodeKey(UUID, '2026-12-16')).toBe(`${UUID}:20261216`);
    });

    it('hashes equal data equally, so a repeated sweep sends nothing new', () => {
        expect(dataHash(data)).toBe(dataHash({ ...data }));
        expect(dataHash(data)).not.toBe(
            dataHash({ ...data, reason: 'all-counterparties-inactive' }),
        );
    });
});

describe('Work 7.0.0 links (partner.no-counterparties)', () => {
    it('names the partner', () => {
        const data = buildPartnerEmptyData({
            partnerUuid: UUID,
            partnerNumber: '10000001',
            partnerName: 'Partner 123',
            reason: 'no-links',
            managerErpId: 'manager-1',
            attached: NOTHING,
        });
        const body = buildPartnerEmptyBody({
            sourceId: 'mivend',
            businessKey: UUID,
            revision: 1,
            data,
            partnerUrl: 'https://manager.example.com/partners/4',
        });
        expectLinkKinds(body, ['partner']);
    });
});
