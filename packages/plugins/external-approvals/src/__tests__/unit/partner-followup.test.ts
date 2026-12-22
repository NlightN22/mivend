import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    buildPartnerFollowupBody,
    buildPartnerFollowupCloseBody,
    type PartnerFollowupFacts,
} from '../../partner-followup/partner-followup-body';
import { actionTaskViolations } from '../../request-contract/request-contract';

const UUID = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const facts: PartnerFollowupFacts = {
    recordUuid: UUID,
    partnerId: 4,
    partnerUuid: '7f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    partnerNumber: '10000001',
    partnerName: 'Partner 123',
    state: 'fading',
    previousState: 'active',
    reasonCode: 'price',
    reasonTitle: 'Цена',
    comment: 'asked for a new price list',
    actionText: 'call on Monday',
    dueDate: '2026-12-20',
    ownerErpId: 'manager-1',
};
const input = { sourceId: 'mivend', businessKey: UUID, revision: 1, facts };

describe('partner follow-up body', () => {
    it('is accepted by the contract and shows titles with the codes', () => {
        const body = buildPartnerFollowupBody(input);
        expect(actionTaskViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            kind: 'partner.followup',
            businessKey: UUID,
            assignee: { system: 'erp', id: 'manager-1' },
            partnerFollowup: {
                partner: { id: facts.partnerUuid, number: '10000001', name: 'Partner 123' },
                state: { code: 'fading', title: 'Угасает' },
                previousState: { code: 'active', title: 'Активный' },
                reason: { code: 'price', title: 'Цена' },
                comment: 'call on Monday\nasked for a new price list',
                dueDate: '2026-12-20',
            },
        });
        expect(body).not.toHaveProperty('items');
    });

    it('omits the previous state and the comment when there are none, and falls back to the code for a missing title', () => {
        const body = buildPartnerFollowupBody({
            ...input,
            facts: {
                ...facts,
                previousState: null,
                comment: null,
                actionText: null,
                reasonTitle: '',
            },
        });
        expect(actionTaskViolations(body)).toEqual([]);
        expect(body?.partnerFollowup).not.toHaveProperty('previousState');
        expect(body?.partnerFollowup).not.toHaveProperty('comment');
        expect(body?.partnerFollowup).toMatchObject({ reason: { code: 'price', title: 'price' } });
    });

    it('sends nothing without an assignee', () => {
        expect(
            buildPartnerFollowupBody({ ...input, facts: { ...facts, ownerErpId: null } }),
        ).toBeNull();
    });

    it('keeps long text inside the contract bounds', () => {
        const body = buildPartnerFollowupBody({
            ...input,
            facts: { ...facts, partnerName: 'N'.repeat(500), comment: 'c'.repeat(5000) },
        });
        expect(actionTaskViolations(body)).toEqual([]);
        expect((body?.partnerFollowup as { comment: string }).comment.length).toBe(2000);
    });

    it('closes with a higher revision and no payload', () => {
        const close = buildPartnerFollowupCloseBody({
            sourceId: 'mivend',
            businessKey: UUID,
            revision: 2,
            ownerErpId: 'manager-1',
        });
        expect(actionTaskViolations(close)).toEqual([]);
        expect(close).toMatchObject({ closed: true, revision: 2 });
        expect(close).not.toHaveProperty('partnerFollowup');
    });

    it('breaks the contract without the due date, with a resolution, or with a foreign payload', () => {
        const body = buildPartnerFollowupBody(input)!;
        const noDate = {
            ...body,
            partnerFollowup: { ...body.partnerFollowup, dueDate: undefined },
        };
        expect(actionTaskViolations(noDate)).not.toEqual([]);
        expect(actionTaskViolations({ ...body, resolution: 'kept' })).not.toEqual([]);
        expect(
            actionTaskViolations({ ...body, kind: 'plan.review', planReview: undefined }),
        ).not.toEqual([]);
    });
});

describe('Work 7.0.0 links (partner.followup)', () => {
    it('names the partner', () => {
        expectLinkKinds(
            buildPartnerFollowupBody({ ...input, managerPublicUrl: 'https://manager.example.com' }),
            ['partner'],
        );
    });
});
