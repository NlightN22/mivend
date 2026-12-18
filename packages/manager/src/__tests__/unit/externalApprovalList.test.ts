import { describe, expect, it } from 'vitest';
import {
    EXTERNAL_STATES,
    EXTERNAL_TYPES,
    EXTERNAL_VIEWS,
    EXTERNAL_STATE_VARIANT,
    externalDocumentPath,
    externalStateLabelKey,
    toExternalFilter,
    type ExternalApprovalItem,
} from '../../api/externalApprovalList';
import en from '../../i18n/en/externalApprovals';
import ru from '../../i18n/ru/externalApprovals';

const item = (over: Partial<ExternalApprovalItem>): ExternalApprovalItem => ({
    id: 'u1',
    type: 'order',
    documentId: '7',
    documentNumber: '1001',
    subject: null,
    requestNumber: null,
    createdAt: '2026-01-01T00:00:00Z',
    state: 'waiting',
    httpStatus: null,
    approvalUrl: null,
    failureKind: null,
    creditTriggers: null,
    approvalType: null,
    ...over,
});

describe('external approvals view', () => {
    it('opens an order by its code and a plan by its id', () => {
        expect(externalDocumentPath(item({}))).toBe('/orders/1001');
        expect(externalDocumentPath(item({ type: 'plan', documentNumber: '5-1' }))).toBe(
            '/sales-plans/7',
        );
        expect(externalDocumentPath(item({ type: 'plan', documentId: null }))).toBeNull();
    });

    it('builds the server filter from the chip and the search, on top of the conditions', () => {
        expect(toExternalFilter({ search: ' 10 ', view: 'waiting', conditions: [] }, [])).toEqual({
            _and: [{ state: { eq: 'waiting' } }, { documentNumber: { contains: '10' } }],
        });
        expect(toExternalFilter({ search: '', view: 'all', conditions: [] }, [])).toEqual({});
    });

    it('translates every state and type in both languages and colors every state', () => {
        for (const lang of [en, ru]) {
            for (const s of EXTERNAL_STATES) expect(lang.list.state).toHaveProperty(s);
            for (const t of EXTERNAL_TYPES) expect(lang.list.type).toHaveProperty(t);
            for (const v of EXTERNAL_VIEWS) expect(lang.list.views).toHaveProperty(v.key);
        }
        for (const s of EXTERNAL_STATES) expect(EXTERNAL_STATE_VARIANT[s]).toBeDefined();
        expect(externalStateLabelKey('something-new')).toBe('externalApprovals.list.state.unknown');
    });
});
