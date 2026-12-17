import { describe, expect, it } from 'vitest';

import { assertHead, assertResponsible } from '../../head-rules';

const code = (fn: () => void): string | undefined => {
    try {
        fn();
    } catch (e) {
        return (e as { extensions?: { code?: string } }).extensions?.code;
    }
    return undefined;
};
const head =
    (over: Partial<Parameters<typeof assertHead>[0]>): (() => void) =>
    () =>
        assertHead({ requested: '1', mayAssign: false, callerId: '1', currentHead: null, ...over });

describe('head rules', () => {
    it('refuses an empty head, also for a holder of the right', () => {
        expect(code(head({ requested: '' }))).toBe('TERRITORY_HEAD_REQUIRED');
        expect(code(head({ requested: '', mayAssign: true }))).toBe('TERRITORY_HEAD_REQUIRED');
    });
    it('a caller without the right creates as the head and cannot name another', () => {
        expect(code(head({}))).toBeUndefined();
        expect(code(head({ requested: '2' }))).toBe('TERRITORY_HEAD_NOT_ALLOWED');
    });
    it('a caller without the right keeps the existing head and cannot change it, not even to self', () => {
        expect(code(head({ requested: '5', currentHead: '5' }))).toBeUndefined();
        expect(code(head({ requested: '1', currentHead: '5' }))).toBe('TERRITORY_HEAD_NOT_ALLOWED');
    });
    it('a holder of the right names anybody', () => {
        expect(code(head({ requested: '7', currentHead: '5', mayAssign: true }))).toBeUndefined();
    });
    it('the responsible person is required', () => {
        expect(code(() => assertResponsible(''))).toBe('TERRITORY_RESPONSIBLE_REQUIRED');
        expect(code(() => assertResponsible('10'))).toBeUndefined();
    });
});
