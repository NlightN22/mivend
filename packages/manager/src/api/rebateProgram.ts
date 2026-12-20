import { adminApi } from './client';
import {
    EndRebateProgramDocument,
    ExitRebateProgramDocument,
    JoinRebateProgramDocument,
    RebateProgramAcceptancesDocument,
    RebateProgramByUuidDocument,
    RecordRebateProgramAcceptanceOnBehalfDocument,
    RebateProgramParticipantsDocument,
    RebateProgramProgressDocument,
    RebateProgramScopeDocument,
    RebateProgramTemplatesDocument,
    RebateProgramsDocument,
    ResumeRebateProgramDocument,
    SaveRebateProgramDraftDocument,
    SubmitRebateProgramDocument,
    SuspendRebateProgramDocument,
    type RebateProgramAcceptancesQuery,
    type RebateProgramByUuidQuery,
    type RebateProgramParticipantsQuery,
    type RebateProgramProgressQuery,
    type RebateProgramTemplatesQuery,
    type RebateProgramsQuery,
    type SaveRebateProgramDraftInput,
} from './generated/graphql';
import type { JoinGoalInput } from '../utils/rebateJoinGoal';

export type RebateProgram = RebateProgramsQuery['rebatePrograms'][number];
export type RebateProgramCard = NonNullable<RebateProgramByUuidQuery['rebateProgram']>;
export type RebateProgramApproval = NonNullable<RebateProgramCard['approval']>;
export type RebateProgramParticipation =
    RebateProgramParticipantsQuery['rebateProgramParticipants'][number];
export type RebateProgramProgress = NonNullable<
    RebateProgramProgressQuery['rebateProgramProgress']
>;
export type RebateProgramAcceptance =
    RebateProgramAcceptancesQuery['rebateProgramAcceptances'][number];
export type RebateProgramTemplate = RebateProgramTemplatesQuery['rebateTemplates'][number];

export const REBATE_PROGRAM_TAKE = 100;
export const REBATE_PARTICIPANT_TAKE = 200;
export const REBATE_ACCEPTANCE_TAKE = 200;

export async function fetchRebatePrograms(ownership?: string): Promise<RebateProgram[]> {
    const variables = { take: REBATE_PROGRAM_TAKE, ownership };
    return (await adminApi(RebateProgramsDocument, variables)).rebatePrograms;
}

export async function fetchRebateProgram(uuid: string): Promise<RebateProgramCard | null> {
    return (await adminApi(RebateProgramByUuidDocument, { uuid })).rebateProgram;
}

export async function fetchProgramTemplates(): Promise<RebateProgramTemplate[]> {
    const all = (await adminApi(RebateProgramTemplatesDocument)).rebateTemplates;
    return all.filter(t => t.kind === 'program');
}

export async function fetchProgramParticipants(
    programUuid: string,
): Promise<RebateProgramParticipation[]> {
    const data = await adminApi(RebateProgramParticipantsDocument, {
        programUuid,
        take: REBATE_PARTICIPANT_TAKE,
    });
    return data.rebateProgramParticipants;
}

export async function fetchProgramProgress(
    programUuid: string,
    partnerUuid: string,
): Promise<{ progress: RebateProgramProgress | null; outsideScope: boolean }> {
    const data = await adminApi(RebateProgramProgressDocument, { programUuid, partnerUuid });
    return {
        progress: data.rebateProgramProgress,
        outsideScope: data.rebateProgramOutsideScope,
    };
}

// The scope summary is optional context: a failed read shows as "not set", never blocks the page.
export async function fetchProgramScopeVersion(programUuid: string): Promise<number | null> {
    const data = await adminApi(RebateProgramScopeDocument, { ownerUuid: programUuid });
    return data.applicabilityScope?.version ?? null;
}

export async function saveProgramDraft(input: SaveRebateProgramDraftInput): Promise<RebateProgram> {
    return (await adminApi(SaveRebateProgramDraftDocument, { input })).saveRebateProgramDraft;
}

const TRANSITIONS = {
    submit: (uuid: string) => adminApi(SubmitRebateProgramDocument, { uuid }),
    suspend: (uuid: string) => adminApi(SuspendRebateProgramDocument, { uuid }),
    resume: (uuid: string) => adminApi(ResumeRebateProgramDocument, { uuid }),
    end: (uuid: string) => adminApi(EndRebateProgramDocument, { uuid }),
};

export type ProgramTransition = keyof typeof TRANSITIONS;

export async function transitionProgram(uuid: string, kind: ProgramTransition): Promise<void> {
    await TRANSITIONS[kind](uuid);
}

export async function joinProgram(
    programUuid: string,
    partnerUuid: string,
    extra: JoinGoalInput & { comment?: string } = {},
): Promise<RebateProgramParticipation> {
    return (await adminApi(JoinRebateProgramDocument, { programUuid, partnerUuid, ...extra }))
        .joinRebateProgram;
}

export async function exitProgram(
    programUuid: string,
    partnerUuid: string,
): Promise<RebateProgramParticipation> {
    return (await adminApi(ExitRebateProgramDocument, { programUuid, partnerUuid }))
        .exitRebateProgram;
}

export async function fetchProgramAcceptances(
    programUuid: string,
): Promise<RebateProgramAcceptance[]> {
    const data = await adminApi(RebateProgramAcceptancesDocument, {
        programUuid,
        take: REBATE_ACCEPTANCE_TAKE,
    });
    return data.rebateProgramAcceptances;
}

export async function recordAcceptanceOnBehalf(
    programUuid: string,
    partnerUuid: string,
    termsVersion: number,
    note: string,
): Promise<void> {
    await adminApi(RecordRebateProgramAcceptanceOnBehalfDocument, {
        programUuid,
        partnerUuid,
        termsVersion,
        note: note.trim() || null,
    });
}
