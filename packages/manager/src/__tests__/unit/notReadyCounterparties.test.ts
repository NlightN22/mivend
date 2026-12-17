import { describe, expect, it } from 'vitest';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import {
    NOT_READY_REASONS,
    notReadyReasonKey,
    toNotReadyQuery,
} from '../../api/notReadyCounterparties';
import { buildNotReadyColumns } from '../../components/partners/notReadyColumns';
import enNotReady from '../../i18n/en/partnerNotReady';
import ruNotReady from '../../i18n/ru/partnerNotReady';

const columns = toFilterColumns(buildNotReadyColumns());

describe('notReadyReasonKey', () => {
    it('translates every known code in both languages', () => {
        for (const code of NOT_READY_REASONS) {
            expect(notReadyReasonKey(code)).toBe(`partners.notReady.reason.${code}`);
            expect(enNotReady.reason).toHaveProperty([code]);
            expect(ruNotReady.reason).toHaveProperty([code]);
        }
    });

    it('maps an unknown code to the neutral label, never the raw code', () => {
        expect(notReadyReasonKey('contract-without-organization')).toBe(
            'partners.notReady.reason.unknown',
        );
    });
});

describe('toNotReadyQuery', () => {
    it('lifts the reason and the orders flag out of the counterparty filter', () => {
        const query = toNotReadyQuery(
            {
                search: ' Acme ',
                conditions: [
                    { columnKey: 'reason', operator: 'in', value: ['no-usable-contract'] },
                    { columnKey: 'orders12', operator: 'in', value: ['true'] },
                ],
            },
            columns,
        );
        expect(query.reason).toBe('no-usable-contract');
        expect(query.hadOrders).toBe(true);
        expect(query.filter).toEqual({ _and: [{ shortName: { contains: 'Acme' } }] });
    });

    it('sends no argument when nothing is chosen, and false for "no orders"', () => {
        expect(toNotReadyQuery({ search: '', conditions: [] }, columns)).toEqual({
            filter: {},
            reason: null,
            hadOrders: null,
        });
        const none = toNotReadyQuery(
            {
                search: '',
                conditions: [{ columnKey: 'orders12', operator: 'in', value: ['false'] }],
            },
            columns,
        );
        expect(none.hadOrders).toBe(false);
    });
});
