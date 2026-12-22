import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateSignedDocumentsResolver } from '../../signed-documents/rebate-signed-documents.resolver';

vi.mock('../../rebate-identity', () => ({ assertSeesPartners: () => undefined }));

describe('rebateAgreementSignedDocuments', () => {
    it('answers an attached file with its non-null uuid and download path', async () => {
        const documents = {
            view: async () => ({
                defaulted: false,
                blocking: false,
                documents: [
                    {
                        contractId: 1,
                        required: ['supplementary-agreement'],
                        missing: [],
                        attached: [
                            { kind: 'supplementary-agreement', fileUuid: 'f-1', fileName: 'a.pdf' },
                        ],
                    },
                ],
            }),
        };
        const resolver = Object.assign(Object.create(RebateSignedDocumentsResolver.prototype), {
            documents,
            visibility: { assertAgreement: async () => undefined },
        }) as RebateSignedDocumentsResolver;

        const answer = (await resolver.rebateAgreementSignedDocuments({} as RequestContext, {
            uuid: 'a',
        })) as { contracts: Array<{ attached: Array<Record<string, string>> }> };

        expect(answer.contracts[0].attached[0]).toEqual({
            uuid: 'f-1',
            kind: 'supplementary-agreement',
            fileName: 'a.pdf',
            downloadUrl: '/contract-file/f-1',
        });
    });
});
