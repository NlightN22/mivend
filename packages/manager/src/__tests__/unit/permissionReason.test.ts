import { describe, expect, it } from 'vitest';
import { permissionReason } from '../../utils/permissionReason';

const messages: Record<string, string> = {
    'access.noRight': 'No right: {rights}',
    'access.noRightAny': 'One of: {rights}',
    'access.or': ' or ',
    'access.and': ' and ',
    'access.rights.A': 'doing A',
};
const i18n = {
    te: (key: string): boolean => key in messages,
    t: (key: string, named?: Record<string, unknown>): string =>
        messages[key].replace('{rights}', String(named?.rights)),
};

describe('permissionReason', () => {
    it('uses the label of a right and falls back to its code', () => {
        expect(permissionReason(i18n, ['A'])).toBe('No right: doing A');
        expect(permissionReason(i18n, ['A', 'Unknown'])).toBe('One of: doing A or Unknown');
        expect(permissionReason(i18n, ['A', 'Unknown'], 'all')).toBe(
            'No right: doing A and Unknown',
        );
    });
});
