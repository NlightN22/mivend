import { describe, expect, it } from 'vitest';
import type { DocFlagAction } from '@mivend/ui-kit';
import type { FindingConsequence } from '../../utils/findingConsequence';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';
import { toDocFlag } from '../../utils/orderDocFlags';
import type { CellProblem } from '../../utils/orderLineProblems';

const finding = {
    id: 'f1',
    messageKey: 'x.y',
    checkCode: 'c',
    facts: {},
} as unknown as OrderCheckFinding;
const problem = (tone: CellProblem['tone'], findings: OrderCheckFinding[] = []): CellProblem => ({
    tone,
    findings,
    notes: ['Requires approval'],
});
const consequence = (c: string): Map<string, FindingConsequence> =>
    new Map([['f1', { consequence: c, label: 'Label', variant: 'danger' } as FindingConsequence]]);

const yes = { offered: true, allowed: true, reason: null as string | null };

describe('toDocFlag', () => {
    it('keeps tone, lists notes before findings and carries the consequence badge', () => {
        const flag = toDocFlag(problem('orange', [finding]), {
            consequences: consequence('require-approval'),
            confirm: yes,
            canReject: true,
        });
        expect(flag.tone).toBe('orange');
        expect(flag.notes[0].text).toBe('Requires approval');
        expect(flag.notes[1].badge).toEqual({
            label: 'Label',
            variant: 'danger',
            caption: expect.any(String),
        });
        expect(flag.notes[1].badge?.caption).not.toBe('');
    });

    it('offers confirm and reject as the caller may', () => {
        const actions = (confirm: typeof yes, canReject: boolean): DocFlagAction[] =>
            toDocFlag(problem('danger', [finding]), {
                consequences: consequence('hold'),
                confirm,
                canReject,
            }).actions!;
        expect(actions(yes, true).map(a => a.key)).toEqual(['confirm', 'reject']);
        expect(actions({ offered: false, allowed: false, reason: null }, false)).toEqual([]);
    });

    it('shows a refused confirm disabled with the reason', () => {
        const [confirm] = toDocFlag(problem('danger', [finding]), {
            consequences: consequence('hold'),
            confirm: { offered: true, allowed: false, reason: 'why' },
            canReject: false,
        }).actions!;
        expect([confirm.disabled, confirm.hint]).toEqual([true, 'why']);
    });
});
