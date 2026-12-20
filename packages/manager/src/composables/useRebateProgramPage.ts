import { onMounted, ref } from 'vue';
import { rebateErrorParts } from '../api/rebate';
import {
    exitProgram,
    fetchProgramAcceptances,
    fetchProgramParticipants,
    fetchProgramProgress,
    fetchProgramScopeVersion,
    fetchProgramTemplates,
    fetchRebateProgram,
    joinProgram,
    recordAcceptanceOnBehalf,
    transitionProgram,
    type ProgramTransition,
    type RebateProgramAcceptance,
    type RebateProgramCard,
    type RebateProgramParticipation,
    type RebateProgramProgress,
    type RebateProgramTemplate,
} from '../api/rebateProgram';
import type { JoinGoalInput } from '../utils/rebateJoinGoal';

export type ProgramFailure = { key: string; issues: string[] };

const failureOf = (e: unknown): ProgramFailure => {
    const parts = rebateErrorParts(e);
    if (!parts) console.warn('[commercial-terms] rebate program call failed:', e);
    return parts ? { key: parts.code, issues: parts.issues } : { key: 'FAILED', issues: [] };
};

export function useRebateProgramPage(uuid: string | null, seesPartners: () => boolean) {
    const program = ref<RebateProgramCard | null>(null);
    const templates = ref<RebateProgramTemplate[]>([]);
    const participants = ref<RebateProgramParticipation[]>([]);
    const acceptances = ref<RebateProgramAcceptance[]>([]);
    const scopeVersion = ref<number | null>(null);
    const progress = ref<Record<string, RebateProgramProgress | null>>({});
    // Participants now outside the program scope, told apart from an unknown turnover.
    const outside = ref<string[]>([]);
    const loading = ref(false);
    const failed = ref(false);
    const actionError = ref<ProgramFailure | null>(null);

    async function loadParticipants(): Promise<void> {
        if (uuid && seesPartners()) participants.value = await fetchProgramParticipants(uuid);
    }

    async function loadAcceptances(): Promise<void> {
        if (uuid && seesPartners() && program.value?.requiresAcceptance)
            acceptances.value = await fetchProgramAcceptances(uuid);
    }

    async function load(): Promise<void> {
        loading.value = true;
        failed.value = false;
        try {
            templates.value = await fetchProgramTemplates();
            if (uuid) {
                program.value = await fetchRebateProgram(uuid);
                if (program.value) {
                    await loadParticipants();
                    await loadAcceptances();
                    scopeVersion.value = await fetchProgramScopeVersion(uuid).catch(() => null);
                }
            }
        } catch (e) {
            failed.value = true;
            console.warn('[commercial-terms] could not load the rebate program:', e);
        } finally {
            loading.value = false;
        }
    }

    async function act(work: () => Promise<void>): Promise<boolean> {
        actionError.value = null;
        try {
            await work();
            return true;
        } catch (e) {
            actionError.value = failureOf(e);
            return false;
        }
    }

    async function transition(kind: ProgramTransition): Promise<void> {
        if (!uuid) return;
        const done = await act(() => transitionProgram(uuid, kind));
        if (done) program.value = await fetchRebateProgram(uuid);
    }

    async function join(partnerUuid: string, goal: JoinGoalInput): Promise<boolean> {
        if (!uuid) return false;
        const done = await act(async () => {
            await joinProgram(uuid, partnerUuid, goal);
        });
        if (done) await loadParticipants();
        return done;
    }

    async function exit(partnerUuid: string): Promise<void> {
        if (!uuid) return;
        if (await act(async () => void (await exitProgram(uuid, partnerUuid))))
            await loadParticipants();
    }

    async function acceptOnBehalf(partnerUuid: string, note: string): Promise<boolean> {
        const current = program.value;
        if (!uuid || !current) return false;
        const done = await act(() =>
            recordAcceptanceOnBehalf(uuid, partnerUuid, current.termsVersion, note),
        );
        if (done) await Promise.all([loadParticipants(), loadAcceptances()]);
        else if (actionError.value?.key === 'TERMS_VERSION_CHANGED') await load();
        return done;
    }

    async function loadProgress(partnerUuid: string): Promise<void> {
        if (!uuid) return;
        await act(async () => {
            const answer = await fetchProgramProgress(uuid, partnerUuid);
            progress.value = { ...progress.value, [partnerUuid]: answer.progress };
            const others = outside.value.filter(p => p !== partnerUuid);
            outside.value = answer.outsideScope ? [...others, partnerUuid] : others;
        });
    }

    onMounted(load);
    return {
        program,
        templates,
        participants,
        acceptances,
        scopeVersion,
        progress,
        outside,
        loading,
        failed,
        actionError,
        load,
        transition,
        join,
        exit,
        acceptOnBehalf,
        loadProgress,
    };
}
