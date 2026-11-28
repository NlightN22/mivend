import { describe, expect, it } from 'vitest';
import {
    approvalReasonView,
    approvalProblemLabelKey,
    approvalProblemVariant,
    approvalStateLabelKey,
    approvalStateVariant,
    isApprovalCardVisible,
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

    it('translates the manager override code and shows a service comment as data', () => {
        expect(approvalReasonView('MANAGER_OVERRIDE')).toEqual({
            key: 'externalApprovals.order.reasonCode.MANAGER_OVERRIDE',
            text: 'MANAGER_OVERRIDE',
        });
        expect(approvalReasonView('Returned for rework')).toEqual({
            key: null,
            text: 'Returned for rework',
        });
    });
});
