import { Injectable } from '@nestjs/common';
import { EventBus, RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { Branch } from '@mivend/plugin-access-control';
import { CheckPolicyChangedEvent } from './check-policy-changed.event';
import { CheckPolicyService, SetCheckScheduleInput, snapshotOf } from './check-policy.service';
import { CHECK_CODE_KIND, CheckStaleRequestWriter } from './check-stale-request.writer';
import { assertValidSchedule, hasSchedule } from './check-schedule';
import { CheckRegistry } from './check-registry';
import { CheckPolicy } from './entities/check-policy.entity';
import { CheckPolicyHistory } from './entities/check-policy-history.entity';

@Injectable()
export class CheckScheduleService {
    constructor(
        private connection: TransactionalConnection,
        private registry: CheckRegistry,
        private policies: CheckPolicyService,
        private eventBus: EventBus,
        private staleRequests: CheckStaleRequestWriter,
    ) {}

    // Every stage is validated before the first write, so a refused schedule changes nothing.
    async set(ctx: RequestContext, input: SetCheckScheduleInput): Promise<CheckPolicy[]> {
        const provider = this.registry.getCheck(input.checkCode);
        if (!provider) throw new Error(`Unknown check "${input.checkCode}"`);
        const stages = input.stage ? [input.stage] : provider.stages;
        for (const stage of stages) {
            if (!provider.stages.includes(stage)) {
                throw new Error(`Check "${input.checkCode}" does not run at stage "${stage}"`);
            }
        }
        const schedule = { warnFrom: input.warnFrom ?? null, blockFrom: input.blockFrom ?? null };
        assertValidSchedule(schedule);
        if (hasSchedule(schedule)) {
            for (const stage of stages) this.registry.assertSchedulable(provider, stage);
        }
        const branchId = input.branchId ?? null;
        if (branchId !== null && !(await this.branchExists(ctx, branchId))) {
            throw new UserInputError(`Unknown branch "${branchId}"`);
        }
        const saved: CheckPolicy[] = [];
        for (const stage of stages) {
            saved.push(await this.setStage(ctx, input.checkCode, stage, branchId, schedule));
        }
        return saved;
    }

    private setStage(
        ctx: RequestContext,
        checkCode: string,
        stage: string,
        branchId: string | null,
        schedule: { warnFrom: string | null; blockFrom: string | null },
    ): Promise<CheckPolicy> {
        const provider = this.registry.getCheck(checkCode)!;
        return withAggregateLock(
            this.connection,
            ctx,
            `check-policy:${checkCode}:${stage}`,
            async txCtx => {
                await this.policies.ensureForStage(txCtx, [provider], stage);
                const repo = this.connection.getRepository(txCtx, CheckPolicy);
                const row = await this.policies.rowFor(repo, checkCode, stage, branchId);
                const before = snapshotOf(row);
                row.warnFrom = schedule.warnFrom;
                row.blockFrom = schedule.blockFrom;
                const saved = await repo.save(row);
                const changed =
                    before.warnFrom !== saved.warnFrom || before.blockFrom !== saved.blockFrom;
                if (changed) {
                    await this.connection.getRepository(txCtx, CheckPolicyHistory).save(
                        new CheckPolicyHistory({
                            checkPolicyId: Number(saved.id),
                            changedByUserId: ctx.activeUserId ? String(ctx.activeUserId) : null,
                            before,
                            after: snapshotOf(saved),
                        }),
                    );
                    await this.staleRequests.request(txCtx, CHECK_CODE_KIND, checkCode);
                    this.eventBus.publish(
                        new CheckPolicyChangedEvent(txCtx, checkCode, stage, before),
                    );
                }
                return saved;
            },
        );
    }

    private async branchExists(ctx: RequestContext, branchId: string): Promise<boolean> {
        return (
            /^\d+$/.test(branchId) &&
            (await this.connection
                .getRepository(ctx, Branch)
                .count({ where: { id: Number(branchId) } })) > 0
        );
    }
}
