import { describe, expect, it } from 'vitest';

import { CONTRACT_BLOCKED_KIND } from '../../contract-term/contract-term-body';
import { mayOpenTask, MAX_NEW_TASKS_PER_RUN } from '../../contract-term/contract-term-plan';

const TODAY = '2026-12-21';

describe('mayOpenTask', () => {
    it('opens no blocked task for a term that ended long ago', () => {
        const budget = { newTasks: 5 };

        expect(mayOpenTask(CONTRACT_BLOCKED_KIND, '2019-05-01', TODAY, budget)).toBe(false);
        expect(mayOpenTask(CONTRACT_BLOCKED_KIND, '2026-12-15', TODAY, budget)).toBe(true);
        expect(budget.newTasks).toBe(4);
    });

    it('stops opening tasks when the pass is out of budget', () => {
        const budget = { newTasks: MAX_NEW_TASKS_PER_RUN };
        const opened = Array.from({ length: MAX_NEW_TASKS_PER_RUN + 3 }, () =>
            mayOpenTask('contract.expiry', '2026-12-31', TODAY, budget),
        ).filter(Boolean);

        expect(opened).toHaveLength(MAX_NEW_TASKS_PER_RUN);
    });
});
