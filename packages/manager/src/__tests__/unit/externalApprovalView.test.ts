import { describe, expect, it } from 'vitest';
import { APPROVAL_REASON_CODES } from 'shared';
import en from '../../i18n/en/externalApprovals';
import ru from '../../i18n/ru/externalApprovals';
import {
    approvalHintKey,
    creditTriggerLabelKeys,
    approvalReasonView,
    approvalProblemDetailView,
    approvalProblemLabelKey,
    approvalProblemVariant,
    approvalStateLabelKey,
    approvalStateVariant,
    isApprovalCardVisible,
    isDiscountApprovalReason,
    isFloorApprovalReason,
} from '../../api/externalApprovalView';

describe('external approval view', () => {
    it('hides the card when no approval is involved or the state is unknown', () => {
        expect(isApprovalCardVisible('NOT_REQUIRED')).toBe(false);
        expect(isApprovalCardVisible(null)).toBe(false);
        expect(isApprovalCardVisible('SOMETHING_NEW')).toBe(false);
        expect(isApprovalCardVisible('AWAITING_APPROVAL')).toBe(true);
        expect(isApprovalCardVisible('NEEDS_MANAGER_DECISION')).toBe(true);
        expect(isApprovalCardVisible('APPROVED')).toBe(true);
    });

    it('maps each state to a badge variant and a translated label key', () => {
        expect(approvalStateVariant('APPROVED')).toBe('success');
        expect(approvalStateVariant('NEEDS_MANAGER_DECISION')).toBe('danger');
        expect(approvalStateVariant('AWAITING_APPROVAL')).toBe('warning');
        expect(approvalStateLabelKey('AWAITING_APPROVAL')).toBe(
            'externalApprovals.state.AWAITING_APPROVAL',
        );
        expect(approvalStateLabelKey('NEW_ONE')).toBe('externalApprovals.state.UNKNOWN');
    });

    it('maps problem kinds without leaking raw server text', () => {
        expect(approvalProblemVariant('WAITING_TOO_LONG')).toBe('warning');
        expect(approvalProblemVariant('FAILED_REQUEST')).toBe('danger');
        expect(approvalProblemLabelKey('FAILED_REQUEST')).toBe(
            'externalApprovals.problem.FAILED_REQUEST',
        );
        expect(approvalProblemLabelKey('X')).toBe('externalApprovals.problem.UNKNOWN');
    });

    it('translates every known reason code and shows an unknown one as it is', () => {
        for (const code of APPROVAL_REASON_CODES) {
            expect(approvalReasonView(code)).toEqual({
                key: `externalApprovals.order.reasonCode.${code}`,
                text: code,
            });
            expect(en.order.reasonCode[code]).toBeTruthy();
            expect(ru.order.reasonCode[code]).toBeTruthy();
        }
        expect(approvalReasonView('SOMETHING_NEW')).toEqual({ key: null, text: 'SOMETHING_NEW' });
    });

    it('translates the floor reason codes in both languages and recognises the floor kind by them', () => {
        for (const code of ['PRICE_BELOW_FLOOR', 'FLOOR_PRODUCT_WITHOUT_ERP_ID']) {
            expect(approvalReasonView(code).key).toBe(`externalApprovals.order.reasonCode.${code}`);
            expect(isFloorApprovalReason(code)).toBe(true);
        }
        expect(isFloorApprovalReason('REQUEST_FAILED')).toBe(false);
        expect(isFloorApprovalReason(null)).toBe(false);
        expect(Object.keys(en.order.reasonCode).sort()).toEqual(
            Object.keys(ru.order.reasonCode).sort(),
        );
    });

    it('translates the discount reason codes in both languages and recognises the discount kind by them', () => {
        for (const code of [
            'DISCOUNT_ABOVE_LIMIT',
            'DISCOUNT_PRODUCT_WITHOUT_ERP_ID',
            'DISCOUNT_NO_MANAGER',
        ]) {
            expect(approvalReasonView(code).key).toBe(`externalApprovals.order.reasonCode.${code}`);
            expect(isDiscountApprovalReason(code)).toBe(true);
            expect(isFloorApprovalReason(code)).toBe(false);
        }
        expect(isDiscountApprovalReason('PRICE_BELOW_FLOOR')).toBe(false);
        expect(en.order.kindDiscount).toBeTruthy();
        expect(ru.order.kindDiscount).toBeTruthy();
    });

    it('splits a problem row into a translated reason and the detail as data', () => {
        for (const code of APPROVAL_REASON_CODES) {
            const v = approvalProblemDetailView({ reasonCode: code, detail: 'HTTP 403' });
            expect(v).toEqual({
                reasonKey: `externalApprovals.order.reasonCode.${code}`,
                reasonText: code,
                rest: 'HTTP 403',
            });
        }
        expect(approvalProblemDetailView({ reasonCode: 'NEW_CODE' }).reasonKey).toBeNull();
        expect(approvalProblemDetailView({ reasonCode: 'NEW_CODE' }).reasonText).toBe('NEW_CODE');
        expect(
            approvalProblemDetailView({ reasonCode: null, httpStatus: 503, detail: 'timeout' }),
        ).toEqual({
            reasonKey: null,
            reasonText: null,
            rest: 'HTTP 503 · timeout',
        });
    });

    it('has one hint per state and no manager override hint', () => {
        expect(approvalHintKey('APPROVED')).toBe('externalApprovals.order.hint.APPROVED');
        expect(approvalHintKey('NEEDS_MANAGER_DECISION')).toBe(
            'externalApprovals.order.hint.NEEDS_MANAGER_DECISION',
        );
        expect('APPROVED_OVERRIDE' in en.order.hint).toBe(false);
        expect('MANAGER_OVERRIDE' in ru.order.reasonCode).toBe(false);
    });

    it('shows the HTTP status once when the detail repeats it', () => {
        expect(approvalProblemDetailView({ httpStatus: 403, detail: 'HTTP 403' }).rest).toBe(
            'HTTP 403',
        );
        expect(approvalProblemDetailView({ httpStatus: 400, detail: 'bad body' }).rest).toBe(
            'HTTP 400 · bad body',
        );
    });
});

describe('rejectedRequestReason', () => {
    it('returns the service message after the status, or the status itself', async () => {
        const { rejectedRequestReason } = await import('../../api/externalApprovalView');
        expect(rejectedRequestReason('HTTP 400 Invalid request content')).toBe(
            'Invalid request content',
        );
        expect(rejectedRequestReason('HTTP 422')).toBe('HTTP 422');
        expect(rejectedRequestReason(null)).toBe('');
    });
});

describe('creditTriggerLabelKeys', () => {
    it('names the amount, the term or both, translated in both languages', () => {
        expect(creditTriggerLabelKeys(['overdue'])).toEqual([
            'externalApprovals.order.creditTrigger.overdue',
        ]);
        expect(creditTriggerLabelKeys(['overdue', 'limit-exceeded'])).toHaveLength(2);
        expect(creditTriggerLabelKeys(['other', null as never])).toEqual([]);
        expect(creditTriggerLabelKeys(null)).toEqual([]);
        for (const code of ['limit-exceeded', 'overdue']) {
            expect(en.order.creditTrigger[code as 'overdue']).toBeTruthy();
            expect(ru.order.creditTrigger[code as 'overdue']).toBeTruthy();
        }
    });
});
