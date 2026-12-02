import { describe, expect, it, Mock, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError } from 'shared';

import { ApprovalStepService } from '../../approval-step.service';
import { WorkflowDefinitionService } from '../../workflow-definition.service';

const ctx = {} as RequestContext;
interface RepoReturningResult {
    find: Mock<() => Promise<{ stepsJson: string }[]>>;
    connection: TransactionalConnection;
}

function repoReturning(n: number): RepoReturningResult {
    const find = vi.fn(async () => Array.from({ length: n }, () => ({ stepsJson: '[]' })));
    const connection = { getRepository: () => ({ find }) } as unknown as TransactionalConnection;
    return { find, connection };
}

describe('approval reads are bounded', () => {
    it('steps of a request: the ceiling passes, one over throws', async () => {
        const ok = repoReturning(1000);
        const steps = await new ApprovalStepService(ok.connection).findSteps(ctx, 1);
        expect(steps).toHaveLength(1000);
        expect(ok.find).toHaveBeenCalledWith(expect.objectContaining({ take: 1001 }));
        const over = repoReturning(1001);
        await expect(
            new ApprovalStepService(over.connection).findSteps(ctx, 1),
        ).rejects.toBeInstanceOf(QueryTooLargeError);
    });

    it('workflow definitions: one over the ceiling throws', async () => {
        const over = repoReturning(1001);
        await expect(
            new WorkflowDefinitionService(over.connection).getAllDefinitions(ctx),
        ).rejects.toBeInstanceOf(QueryTooLargeError);
    });
});
