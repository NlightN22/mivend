import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { i18n } from '../../i18n';
import { loadCatalogue } from '../../i18n/locales';
import { roleBadgeLabel } from '../../utils/roleBadgeLabel';

const initial = i18n.global.locale.value;

beforeAll(async () => {
    i18n.global.setLocaleMessage('ru', await loadCatalogue('ru'));
});

afterEach(() => {
    i18n.global.locale.value = initial;
});

describe('roleBadgeLabel', () => {
    it('translates a default role by its code in the current language', () => {
        i18n.global.locale.value = 'ru';
        const ru = roleBadgeLabel('department-head');
        i18n.global.locale.value = 'en';
        expect(roleBadgeLabel('department-head')).toBe('Department head');
        expect(ru).toMatch(/[а-яё]/i);
    });

    it('shows a custom role by its own name', () => {
        i18n.global.locale.value = 'ru';
        expect(roleBadgeLabel('key-accounts')).toBe('Key Accounts');
    });
});
