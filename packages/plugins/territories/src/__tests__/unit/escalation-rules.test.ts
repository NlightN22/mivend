import { describe, expect, it } from 'vitest';

import {
    buildDigests,
    notifiable,
    recipientsOf,
    type EscalationCandidate,
    type EscalationRecipients,
} from '../../escalation-rules';

const recipients: EscalationRecipients = {
    heads: new Map([['dept-1', ['10', '11']]]),
    directors: ['90'],
};
const at = (
    counterpartyId: number,
    departmentErpId: string | null,
    level: 1 | 2,
): EscalationCandidate => ({
    counterpartyId,
    departmentErpId,
    level,
});

describe('escalation recipients', () => {
    it('sends level 1 to the heads of the counterparty department and level 2 to the directors', () => {
        expect(recipientsOf(at(1, 'dept-1', 1), recipients)).toEqual(['10', '11']);
        expect(recipientsOf(at(1, 'dept-1', 2), recipients)).toEqual(['90']);
    });

    it('has no level 1 recipient for a department without a head or without a department', () => {
        expect(recipientsOf(at(1, 'dept-9', 1), recipients)).toEqual([]);
        expect(recipientsOf(at(1, null, 1), recipients)).toEqual([]);
        expect(recipientsOf(at(1, null, 2), recipients)).toEqual(['90']);
    });

    it('leaves out candidates nobody can be told about', () => {
        const all = [at(1, 'dept-1', 1), at(2, 'dept-9', 1), at(3, 'dept-9', 2)];
        expect(notifiable(all, recipients).map(c => c.counterpartyId)).toEqual([1, 3]);
    });
});

describe('escalation digests', () => {
    it('makes one notice per recipient, level and department', () => {
        const digests = buildDigests(
            [at(1, 'dept-1', 1), at(2, 'dept-1', 1), at(3, 'dept-1', 2), at(4, 'dept-2', 2)],
            recipients,
        );
        const level1 = digests.filter(d => d.level === 1);
        expect(level1.map(d => [d.recipientId, d.counterpartyIds])).toEqual([
            ['10', [1, 2]],
            ['11', [1, 2]],
        ]);
        const level2 = digests.filter(d => d.level === 2);
        expect(level2.map(d => [d.recipientId, d.departmentErpId, d.counterpartyIds])).toEqual([
            ['90', 'dept-1', [3]],
            ['90', 'dept-2', [4]],
        ]);
    });
});
