import { describe, expect, it } from 'vitest';

import { decideTransfer, type TransferFact } from '../../rebate-transfer-fact';

const accepted: TransferFact = { type: 'accepted', version: 1 };
const rejected: TransferFact = { type: 'rejected', version: 1, reason: 'unknown-reference' };
const posted: TransferFact = {
    type: 'posted',
    version: 1,
    documentId: 'doc-1',
    documentNumber: 'N-7',
};

describe('decideTransfer', () => {
    it('moves forward: not sent, accepted, posted', () => {
        expect(decideTransfer({ status: 'not_sent', version: 1 }, accepted)).toMatchObject({
            apply: true,
            status: 'accepted',
        });
        expect(decideTransfer({ status: 'accepted', version: 1 }, posted)).toEqual({
            apply: true,
            status: 'posted',
            erpId: 'doc-1',
            note: 'N-7',
        });
    });

    it('records the reason of a refusal', () => {
        expect(decideTransfer({ status: 'not_sent', version: 1 }, rejected)).toMatchObject({
            apply: true,
            status: 'rejected',
            note: 'unknown-reference',
        });
    });

    it('lets a later refusal cancel an acceptance', () => {
        expect(decideTransfer({ status: 'accepted', version: 1 }, rejected)).toMatchObject({
            apply: true,
            status: 'rejected',
        });
    });

    it('never lowers the status and ignores a repeat', () => {
        expect(decideTransfer({ status: 'posted', version: 1 }, rejected)).toEqual({
            apply: false,
            why: 'already-posted',
        });
        expect(decideTransfer({ status: 'rejected', version: 1 }, accepted)).toEqual({
            apply: false,
            why: 'not-newer',
        });
        expect(decideTransfer({ status: 'accepted', version: 1 }, accepted)).toEqual({
            apply: false,
            why: 'not-newer',
        });
    });

    it('ignores a fact about a lower version', () => {
        expect(decideTransfer({ status: 'not_sent', version: 2 }, posted)).toEqual({
            apply: false,
            why: 'stale-version',
        });
    });
});
