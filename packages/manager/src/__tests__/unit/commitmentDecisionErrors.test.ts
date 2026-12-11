import { describe, expect, it } from 'vitest';
import { AdminApiError } from '../../api/client';
import {
    COMMITMENT_DECISION_ERROR_KEYS,
    commitmentDecisionErrorMessage,
} from '../../api/commitmentDecisionErrors';
import en from '../../i18n/en/commitmentDecision';
import ru from '../../i18n/ru/commitmentDecision';

function lookup(tree: unknown, key: string): unknown {
    return key
        .split('.')
        .slice(1)
        .reduce<unknown>(
            (node, part) => (node as Record<string, unknown> | undefined)?.[part],
            tree,
        );
}

describe('commitmentDecisionErrorMessage', () => {
    it('has every key in both languages', () => {
        for (const key of COMMITMENT_DECISION_ERROR_KEYS) {
            expect(typeof lookup(en, key), key).toBe('string');
            expect(typeof lookup(ru, key), key).toBe('string');
        }
    });

    it('translates a known code and keeps the text of an unknown one', () => {
        const known = new AdminApiError('x', { code: 'COMMITMENT_DECISION_ALREADY_DECIDED' });
        expect(commitmentDecisionErrorMessage(known, key => `t:${key}`)).toBe(
            't:commitmentDecision.errors.alreadyDecided',
        );
        const other = new AdminApiError('Something else', { code: 'NEW_CODE' });
        expect(commitmentDecisionErrorMessage(other, key => key)).toBe('Something else');
    });
});
