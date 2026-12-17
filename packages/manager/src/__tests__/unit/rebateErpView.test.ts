import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/rebateErp';
import ru from '../../i18n/ru/rebateErp';
import { ERP_ANOMALY_VARIANT, ERP_STATE_VARIANT } from '../../utils/rebateErpView';

const SERVER_STATES = ['notSent', 'blocked', 'sent', 'accepted', 'posted', 'rejected'];
const SERVER_ANOMALIES = [
    'unanswered',
    'rejected',
    'versionMismatch',
    'amountChanged',
    'duplicate',
];
const SERVER_KINDS = ['regular', 'recovery'];

describe('rebate ERP exchange view maps', () => {
    it('gives every server state a badge variant and a label in both languages', () => {
        for (const state of SERVER_STATES) {
            expect(ERP_STATE_VARIANT[state]).toBeTruthy();
            expect(en.state[state as keyof typeof en.state]).toBeTruthy();
            expect(ru.state[state as keyof typeof ru.state]).toBeTruthy();
        }
        expect(Object.keys(ERP_STATE_VARIANT).sort()).toEqual([...SERVER_STATES].sort());
    });

    it('gives every anomaly a variant, a label and a detail template in both languages', () => {
        for (const anomaly of SERVER_ANOMALIES) {
            expect(ERP_ANOMALY_VARIANT[anomaly]).toBeTruthy();
            for (const locale of [en, ru]) {
                expect(locale.anomaly[anomaly as keyof typeof en.anomaly]).toBeTruthy();
                const template = locale.detail[anomaly as keyof typeof en.detail];
                if (anomaly === 'amountChanged') {
                    expect(template).toContain('{sent}');
                    expect(template).toContain('{now}');
                } else expect(template).toContain('{detail}');
            }
        }
        expect(Object.keys(ERP_ANOMALY_VARIANT).sort()).toEqual([...SERVER_ANOMALIES].sort());
    });

    it('labels both settlement kinds in both languages', () => {
        for (const kind of SERVER_KINDS) {
            expect(en.kind[kind as keyof typeof en.kind]).toBeTruthy();
            expect(ru.kind[kind as keyof typeof ru.kind]).toBeTruthy();
        }
    });

    it('marks problem states with a warning or danger variant, and rejected as danger', () => {
        expect(ERP_STATE_VARIANT.rejected).toBe('danger');
        expect(ERP_STATE_VARIANT.blocked).toBe('warning');
        expect(ERP_STATE_VARIANT.posted).toBe('success');
        expect(ERP_ANOMALY_VARIANT.rejected).toBe('danger');
    });

    it('does not crash on an unknown state or anomaly', () => {
        expect(ERP_STATE_VARIANT.brandNewState).toBeUndefined();
        expect(ERP_ANOMALY_VARIANT.brandNewAnomaly).toBeUndefined();
        expect(ERP_STATE_VARIANT.brandNewState ?? 'neutral').toBe('neutral');
    });

    it('keeps the same catalogue keys in en and ru', () => {
        const keys = (v: unknown, p = ''): string[] =>
            typeof v === 'object' && v !== null
                ? Object.entries(v).flatMap(([k, x]) => keys(x, p ? `${p}.${k}` : k))
                : [p];
        expect(keys(ru).sort()).toEqual(keys(en).sort());
    });
});
