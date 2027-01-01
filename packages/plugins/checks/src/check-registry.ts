import { Injectable } from '@nestjs/common';

import {
    applySchedule,
    CHECK_SCHEDULE_ERRORS,
    CheckScheduleRefusedError,
    PolicySchedule,
} from './check-schedule';
import type { CheckProvider, SubjectTypeDefinition } from './registry-types';
import { CONSEQUENCES, CONSEQUENCE_STRENGTH, DEFAULT_CONSEQUENCE } from './types';

const GATING_STAGES: readonly string[] = ['pre-reserve', 'pre-send-to-erp'];
import type { Consequence } from './types';

// Other plugins inject this and register from onModuleInit; no ordering between plugins is
// assumed, so each cross-reference is validated whenever both sides are known.
@Injectable()
export class CheckRegistry {
    private readonly subjectTypes = new Map<string, SubjectTypeDefinition>();
    private readonly providers = new Map<string, CheckProvider>();

    registerSubjectType<S>(definition: SubjectTypeDefinition<S>): void {
        if (this.subjectTypes.has(definition.type)) {
            throw new Error(`Subject type "${definition.type}" is already registered`);
        }
        if (definition.stages.length === 0) {
            throw new Error(`Subject type "${definition.type}" declares no stages`);
        }
        if (!definition.ephemeral && (!definition.loadSubject || !definition.lockKey)) {
            throw new Error(
                `Subject type "${definition.type}" needs loadSubject and lockKey (or ephemeral)`,
            );
        }
        for (const consequence of definition.allowedConsequences) {
            if (!CONSEQUENCES.includes(consequence)) {
                throw new Error(`Unknown consequence "${consequence}" on "${definition.type}"`);
            }
        }
        for (const [stage, extra] of Object.entries(definition.stageConsequences ?? {})) {
            if (!definition.stages.includes(stage)) {
                throw new Error(
                    `Unknown stage "${stage}" in stageConsequences of "${definition.type}"`,
                );
            }
            for (const consequence of extra) {
                if (!CONSEQUENCES.includes(consequence)) {
                    throw new Error(`Unknown consequence "${consequence}" on "${definition.type}"`);
                }
            }
        }
        const stored = definition as SubjectTypeDefinition;
        this.subjectTypes.set(definition.type, stored);
        for (const provider of this.providers.values()) {
            if (provider.subjectType === definition.type) {
                this.assertCompatible(provider, stored);
            }
        }
    }

    registerCheck<S>(provider: CheckProvider<S>): void {
        if (this.providers.has(provider.code)) {
            throw new Error(`Check "${provider.code}" is already registered`);
        }
        const stored = provider as CheckProvider;
        const subjectType = this.subjectTypes.get(provider.subjectType);
        if (subjectType) {
            this.assertCompatible(stored, subjectType);
        }
        this.providers.set(provider.code, stored);
    }

    getSubjectType(type: string): SubjectTypeDefinition {
        const definition = this.subjectTypes.get(type);
        if (!definition) {
            throw new Error(`Unknown subject type "${type}"`);
        }
        return definition;
    }

    findSubjectType(type: string): SubjectTypeDefinition | undefined {
        return this.subjectTypes.get(type);
    }

    getCheck(code: string): CheckProvider | undefined {
        return this.providers.get(code);
    }

    listChecks(subjectType?: string): CheckProvider[] {
        const all = [...this.providers.values()];
        return subjectType ? all.filter(p => p.subjectType === subjectType) : all;
    }

    listForStage(subjectType: string, stage: string): CheckProvider[] {
        this.assertStage(this.getSubjectType(subjectType), stage);
        return this.listChecks(subjectType).filter(p => p.stages.includes(stage));
    }

    assertStage(definition: SubjectTypeDefinition, stage: string): void {
        if (!definition.stages.includes(stage)) {
            throw new Error(
                `Stage "${stage}" is not defined for subject type "${definition.type}"`,
            );
        }
    }

    private assertCompatible(provider: CheckProvider, subjectType: SubjectTypeDefinition): void {
        for (const stage of provider.stages) {
            if (!subjectType.stages.includes(stage)) {
                throw new Error(
                    `Check "${provider.code}" uses stage "${stage}" unknown to "${subjectType.type}"`,
                );
            }
        }
        for (const stage of Object.keys(provider.stageDefaults ?? {})) {
            if (!provider.stages.includes(stage)) {
                throw new Error(
                    `Check "${provider.code}" has a default for unused stage "${stage}"`,
                );
            }
        }
        for (const stage of provider.stages) {
            const fallback = this.defaultConsequence(provider, stage);
            if (!this.allowedConsequences(subjectType, stage).includes(fallback)) {
                throw new Error(
                    `Default consequence "${fallback}" of "${provider.code}" at "${stage}" is not allowed for "${subjectType.type}"`,
                );
            }
        }
    }

    defaultConsequence(provider: CheckProvider, stage: string): Consequence {
        const declared =
            provider.stageDefaults?.[stage] ?? provider.defaultConsequence ?? DEFAULT_CONSEQUENCE;
        return this.enforceHard(provider, stage, { consequence: declared, enabled: true })
            .consequence;
    }

    // The gates are the stages that decide a reservation or an ERP send; a hard control never goes below `hold` there.
    enforceHard<P extends { consequence: Consequence; enabled: boolean }>(
        provider: CheckProvider,
        stage: string,
        policy: P,
    ): P {
        if (!provider.hard || !GATING_STAGES.includes(stage)) return policy;
        const consequence =
            CONSEQUENCE_STRENGTH[policy.consequence] < CONSEQUENCE_STRENGTH.hold
                ? 'hold'
                : policy.consequence;
        return { ...policy, enabled: true, consequence };
    }

    // The policy every reader applies: the schedule first, then the floor of a hard control.
    effectivePolicy<P extends { consequence: Consequence; enabled: boolean } & PolicySchedule>(
        provider: CheckProvider,
        stage: string,
        policy: P,
        today: string,
    ): P {
        return this.enforceHard(provider, stage, applySchedule(policy, today));
    }

    scheduleRefusal(
        provider: CheckProvider,
        stage: string,
    ): keyof typeof CHECK_SCHEDULE_ERRORS | null {
        if (provider.hard && GATING_STAGES.includes(stage)) return 'hardControl';
        const subjectType = this.getSubjectType(provider.subjectType);
        return this.allowedConsequences(subjectType, stage).includes('warn')
            ? null
            : 'warnNotAllowed';
    }

    assertSchedulable(provider: CheckProvider, stage: string): void {
        const refusal = this.scheduleRefusal(provider, stage);
        if (refusal) throw new CheckScheduleRefusedError(refusal);
    }

    defaultEnabled(provider: CheckProvider, stage: string): boolean {
        const setting = provider.defaultEnabled;
        return typeof setting === 'object' ? (setting[stage] ?? true) : (setting ?? true);
    }

    allowedConsequences(subjectType: SubjectTypeDefinition, stage: string): readonly Consequence[] {
        return [
            ...subjectType.allowedConsequences,
            ...(subjectType.stageConsequences?.[stage] ?? []),
        ];
    }
}
