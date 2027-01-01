import { describe, expect, it } from 'vitest';

import {
    buildSignedCopyNoticeBody,
    buildSignedCopyNoticeCloseBody,
    signedCopyNoticeKey,
    unconfirmedRegisterUrl,
} from '../../signed-copy-notice/signed-copy-notice-body';

const base = {
    sourceId: 'mivend',
    businessKey: 'manager-1:2027-02-01',
    revision: 1,
    ownerErpId: 'manager-1',
};

describe('signed-copy reminder body', () => {
    it('keys a task by recipient and block date', () => {
        expect(signedCopyNoticeKey('manager-1', '2027-02-01')).toBe('manager-1:2027-02-01');
    });

    it('carries only counts, the date and one register link', () => {
        const body = buildSignedCopyNoticeBody({
            ...base,
            blockFrom: '2027-02-01',
            contractCount: 3,
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(body).toEqual({
            source: 'mivend',
            kind: 'contract.signed-copy-block-soon',
            businessKey: 'manager-1:2027-02-01',
            revision: 1,
            assignee: { system: 'erp', id: 'manager-1' },
            links: [
                {
                    kind: 'contract',
                    url: 'https://manager.example.com/contracts?filters=scanConfirmed%3AisFalse%3A',
                },
            ],
            signedCopyNotice: { blockFrom: '2027-02-01', contractCount: 3 },
        });
    });

    it('leaves the link out when the manager address is not an https URL', () => {
        expect(unconfirmedRegisterUrl(undefined)).toBeUndefined();
        expect(unconfirmedRegisterUrl('http://manager.example.com')).toBeUndefined();
    });

    it('closes with the same key, the next revision and no payload', () => {
        expect(buildSignedCopyNoticeCloseBody({ ...base, revision: 2 })).toEqual({
            source: 'mivend',
            kind: 'contract.signed-copy-block-soon',
            businessKey: 'manager-1:2027-02-01',
            revision: 2,
            assignee: { system: 'erp', id: 'manager-1' },
            closed: true,
        });
    });
});
