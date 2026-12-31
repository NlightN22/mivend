import { describe, expect, it } from 'vitest';

import {
    buildNonFulfilmentBody,
    type NonFulfilmentBody,
} from '../../commitment-non-fulfilment/non-fulfilment-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const body = buildNonFulfilmentBody(
    {
        commitmentUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
        commitmentNumber: '1000000042',
        kind: 'amount',
        scope: 'all',
        target: '1000',
        consumed: '10',
        currency: 'RUB',
        contractId: 7,
        partnerName: 'Partner 1',
        periodStart: '2026-10-01',
        periodEnd: '2026-12-31',
        managerErpId: 'mgr-1',
        initiatorErpId: 'mgr-1',
    },
    1,
    { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
) as NonFulfilmentBody;
const part = body.commitmentNonFulfilment;
const withPart = (over: Record<string, unknown>): Record<string, unknown> => ({
    ...body,
    commitmentNonFulfilment: { ...part, ...over },
});
const result = part.results[0];

describe('commitment.non-fulfilment against the request contract (Work 8.4.0)', () => {
    it('accepts the built body', () => {
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it.each([
        [
            'more than 50 commitments',
            withPart({ commitments: Array(51).fill(part.commitments[0]) }),
        ],
        ['no commitments', withPart({ commitments: [] })],
        ['more than 200 results', withPart({ results: Array(201).fill(result) })],
        ['a negative ratio', withPart({ results: [{ ...result, ratio: -0.1 }] })],
        ['an unknown state', withPart({ results: [{ ...result, state: 'late' }] })],
        [
            'a result link that is not https',
            withPart({ results: [{ ...result, url: 'http://x.example.com' }] }),
        ],
        [
            'a result without a link',
            withPart({ results: [{ metric: 'm', planned: 1, actual: 1, ratio: 1, state: 'met' }] }),
        ],
        ['a missing consequence note', withPart({ consequenceNote: undefined })],
        ['a letter in the number', { ...body, documentNumber: '12A' }],
        ['a number over 18 digits', { ...body, documentNumber: '1'.repeat(19) }],
        ['a document id that is not a uuid', { ...body, documentId: 'commitment-1' }],
        ['no document link', { ...body, documentUrl: undefined }],
        ['a foreign part', { ...body, currency: 'RUB', credit: {} }],
    ])('refuses %s', (_name, bad) => {
        expect(approvalBodyViolations(bad).length).toBeGreaterThan(0);
    });
});
