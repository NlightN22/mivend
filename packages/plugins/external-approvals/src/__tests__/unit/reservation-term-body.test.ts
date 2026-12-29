import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import { buildReservationTermBody } from '../../reservation-term/reservation-term-body';
import type { ReservationTermFacts } from '../../reservation-term/reservation-term-body';
import { capRefusal, failureCodeOf } from '../../reservation-term/reservation-term-rejection';
import { mapResponse } from '../../response-mapping';

const facts: ReservationTermFacts = {
    requestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '1001-01',
    orderCode: '1001',
    counterpartyId: 41,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'Customer 1',
    currentExpiry: '2026-12-20',
    requestedDays: 5,
    totalDays: 25,
    prepaid: false,
    justification: '  late delivery ',
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('buildReservationTermBody', () => {
    it('names the ERP manager of the counterparty as the participant, and only when known', () => {
        const withManager = buildReservationTermBody({ ...facts, managerErpId: 'mgr-1' }, options);
        expect(withManager.participants).toEqual({ manager: { system: 'erp', id: 'mgr-1' } });
        expect(approvalBodyViolations(withManager)).toEqual([]);
        for (const unknown of [null, '', undefined]) {
            const body = buildReservationTermBody({ ...facts, managerErpId: unknown }, options);
            expect(body).not.toHaveProperty('participants');
        }
    });

    it('sends the facts of a later end date, with no role, threshold or approver', () => {
        const body = buildReservationTermBody(facts, options);
        expect(body).toMatchObject({
            approvalType: 'reservation.extension',
            documentId: facts.requestUuid,
            documentNumber: '1001-01',
            initiator: { system: 'erp', id: 'staff-1' },
            reservationExtension: {
                customer: { id: 'cp-1', name: 'Customer 1' },
                currentExpiry: '2026-12-20',
                requestedDays: 5,
                totalDays: 25,
                prepaid: false,
                justification: 'late delivery',
            },
        });
        expect(body).not.toHaveProperty('participants');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('omits the current end date and an empty reason of a first reservation', () => {
        const body = buildReservationTermBody(
            { ...facts, currentExpiry: null, justification: null },
            options,
        );
        expect(body.reservationExtension).not.toHaveProperty('currentExpiry');
        expect(body.reservationExtension).not.toHaveProperty('justification');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it.each([0, 366])('is refused by the contract with totalDays %i', totalDays => {
        const body = buildReservationTermBody({ ...facts, totalDays }, options);
        expect(approvalBodyViolations(body)).not.toEqual([]);
    });
});

describe('reservation term cross rule', () => {
    it('refuses a total below the days asked', () => {
        const body = buildReservationTermBody({ ...facts, requestedDays: 30 }, options);
        expect(approvalBodyViolations(body)).toEqual([
            'reservationExtension.totalDays is below requestedDays',
        ]);
    });
});

describe('approvals service answers for a reservation term', () => {
    it('treats an automatic approval as accepted: the result event applies it', () => {
        const body = { approvalId: 'a-1', state: 'approved', auto: true };
        expect(mapResponse(201, body)).toEqual({ kind: 'accepted', approvalId: 'a-1' });
    });

    it('recognises the cap refusal and keeps the text that names the cap', () => {
        const body = {
            detail: 'reservationExtension.totalDays must not exceed 90',
            violations: [
                { field: 'reservationExtension.totalDays', id: 'reservation.total-above-cap' },
            ],
        };
        const text = capRefusal(400, body);
        expect(text).toBe('reservationExtension.totalDays must not exceed 90');
        expect(failureCodeOf(text, 400)).toBe('total-above-cap');
    });

    it('separates a refused body from a delivery problem', () => {
        expect(capRefusal(400, { detail: 'currency is required' })).toBeNull();
        expect(failureCodeOf(null, 400)).toBe('rejected-body');
        expect(failureCodeOf(null, 403)).toBe('rejected-body');
        expect(failureCodeOf(null, 503)).toBe('delivery');
        expect(failureCodeOf(null, null)).toBe('delivery');
    });
});

describe('Work 7.0.0 links (reservation.extension)', () => {
    it('names the counterparty and the document', () => {
        expectLinkKinds(buildReservationTermBody(facts, options), ['counterparty', 'document']);
    });
});
