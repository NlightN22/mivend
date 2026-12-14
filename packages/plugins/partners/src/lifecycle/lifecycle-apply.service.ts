import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { getManyBounded, lockAggregates } from 'shared';

import { PartnerLifecycleState } from './entities/partner-lifecycle-state.entity';
import { PartnerLifecycleTransition } from './entities/partner-lifecycle-transition.entity';
import { computeLifecycleState } from './lifecycle-rules';
import type { LifecycleMethodParams } from './lifecycle-rules';
import type { PartnerLifecycleFacts, PartnerLifecycleStateName } from './lifecycle-states';

export const lifecycleLockKey = (partnerId: number): string => `partner-lifecycle:${partnerId}`;

export interface ApplyResult {
    changed: number;
    unchanged: number;
}

// The state is recomputed from the facts and the stored state read under the partners' locks, so a repeat or a concurrent run makes no second transition.
@Injectable()
export class LifecycleApplyService {
    constructor(private readonly connection: TransactionalConnection) {}

    apply(
        ctx: RequestContext,
        method: LifecycleMethodParams & { id: number },
        facts: ReadonlyMap<number, PartnerLifecycleFacts>,
        today: string,
        now: Date = new Date(),
    ): Promise<ApplyResult> {
        return this.connection.withTransaction(ctx, async tx => {
            const ids = [...facts.keys()].sort((a, b) => a - b);
            await lockAggregates(this.connection, tx, ids.map(lifecycleLockKey));
            const states = this.connection.getRepository(tx, PartnerLifecycleState);
            const stored = ids.length
                ? await getManyBounded(
                      states.createQueryBuilder('s').where('"s"."partnerId" IN (:...ids)', { ids }),
                      ids.length,
                  )
                : [];
            const byPartner = new Map(stored.map(row => [row.partnerId, row]));
            const transitions: Array<Partial<PartnerLifecycleTransition>> = [];
            const result: ApplyResult = { changed: 0, unchanged: 0 };
            for (const partnerId of ids) {
                const partnerFacts = facts.get(partnerId)!;
                const row = byPartner.get(partnerId) ?? null;
                const next = computeLifecycleState(
                    partnerFacts,
                    method,
                    row
                        ? { state: row.state as PartnerLifecycleStateName, since: row.since }
                        : null,
                    today,
                );
                if (next === null) continue;
                if (row && row.state === next) {
                    await states.update(row.id, {
                        facts: partnerFacts,
                        computedAt: now,
                        methodId: method.id,
                    });
                    result.unchanged += 1;
                    continue;
                }
                transitions.push({
                    partnerId,
                    fromState: row?.state ?? null,
                    toState: next,
                    transitionDate: today,
                    methodId: method.id,
                    facts: partnerFacts,
                });
                if (row)
                    await states.update(row.id, {
                        state: next,
                        since: today,
                        facts: partnerFacts,
                        computedAt: now,
                        methodId: method.id,
                    });
                else
                    await states.save(
                        new PartnerLifecycleState({
                            partnerId,
                            state: next,
                            since: today,
                            facts: partnerFacts,
                            computedAt: now,
                            methodId: method.id,
                        }),
                    );
                result.changed += 1;
            }
            if (transitions.length)
                await this.connection
                    .getRepository(tx, PartnerLifecycleTransition)
                    .save(transitions.map(t => new PartnerLifecycleTransition(t)));
            return result;
        });
    }
}
