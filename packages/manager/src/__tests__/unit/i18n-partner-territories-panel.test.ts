import { describe, expect, it } from 'vitest';
import en from '../../i18n/en';
import ru from '../../i18n/ru';
import component from '../../components/partners/PartnerOverviewTerritories.vue?raw';

const lookup = (messages: unknown, key: string): unknown =>
    key
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], messages);

describe('partner territories panel texts', () => {
    it('every literal key of the panel exists in both languages', () => {
        const keys = [...component.matchAll(/t\('([^']+)'/g)].map(m => m[1]);
        expect(keys.length).toBeGreaterThan(0);
        for (const messages of [en, ru]) {
            for (const key of keys) expect(lookup(messages, key), key).toEqual(expect.any(String));
        }
    });
});
