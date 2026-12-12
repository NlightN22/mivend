import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ScopeSavedEvaluationService } from '@mivend/plugin-commercial-scope';

import type { TraceCandidate } from './price-trace';

export interface ScopedCandidate {
    candidate: TraceCandidate;
    scopeUuid: string;
}

// Pins the scope version and the per-criterion reasons on the trace candidates of rules that have a scope.
@Injectable()
export class PriceTraceScopeService {
    constructor(private readonly scopes: ScopeSavedEvaluationService) {}

    // One evaluation per distinct scope for the whole order pass, never one per rule or line.
    async annotate(
        ctx: RequestContext,
        items: readonly ScopedCandidate[],
        subjectId: number,
    ): Promise<void> {
        const byScope = new Map<string, TraceCandidate[]>();
        for (const { candidate, scopeUuid } of items) {
            byScope.set(scopeUuid, [...(byScope.get(scopeUuid) ?? []), candidate]);
        }
        for (const [scopeUuid, candidates] of byScope) {
            const evaluation = await this.scopes.evaluate(ctx, scopeUuid, [subjectId]);
            const subject = evaluation.subjects.find(s => s.subjectId === subjectId);
            for (const candidate of candidates) {
                candidate.scope = {
                    uuid: evaluation.scopeUuid,
                    version: evaluation.scopeVersion,
                    definitionVersions: evaluation.definitionVersions,
                    result: subject?.result ?? 'unknown',
                    criteria: subject?.criteria ?? [],
                };
            }
        }
    }
}
