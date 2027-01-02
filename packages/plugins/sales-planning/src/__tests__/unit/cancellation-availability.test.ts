import { describe, expect, it } from 'vitest';

import {
    PLAN_CANCEL_ENDED_DIRECTOR_ONLY,
    PLAN_CANCEL_OPEN_REVISION,
    cancelAvailability,
    type CancelFacts,
} from '../../cancellation-rules';

const base: CancelFacts = {
    maySubmit: true,
    writesWhole: true,
    hasEffective: true,
    pending: false,
    ended: false,
    companyWide: false,
    openRevision: false,
};

describe('cancelAvailability', () => {
    it('leaves a running plan unchanged for the owner', () => {
        expect(cancelAvailability(base)).toEqual({ canCancel: true, blockedReason: null });
        expect(cancelAvailability({ ...base, openRevision: true })).toEqual({
            canCancel: false,
            blockedReason: PLAN_CANCEL_OPEN_REVISION,
        });
    });

    it('lets the company-wide scope cancel an ended plan', () => {
        expect(cancelAvailability({ ...base, ended: true, companyWide: true })).toEqual({
            canCancel: true,
            blockedReason: null,
        });
    });

    it('refuses an ended plan to anyone else, with a reason', () => {
        expect(cancelAvailability({ ...base, ended: true })).toEqual({
            canCancel: false,
            blockedReason: PLAN_CANCEL_ENDED_DIRECTOR_ONLY,
        });
    });

    it('gives no reason to a caller who could not ask anyway', () => {
        for (const over of [{ maySubmit: false }, { writesWhole: false }, { pending: true }]) {
            expect(cancelAvailability({ ...base, ended: true, ...over }).blockedReason).toBeNull();
        }
    });

    it('still blocks an ended plan of the director while a version is open', () => {
        expect(
            cancelAvailability({ ...base, ended: true, companyWide: true, openRevision: true }),
        ).toMatchObject({ canCancel: false, blockedReason: PLAN_CANCEL_OPEN_REVISION });
    });
});
