import { adminApi } from './client';
import {
    ChangeSalesPlanLinesUnderDocument,
    SalesPlanSubjectOptionsDocument,
    type SalesPlanLineUpsertInput,
} from './generated/graphql';

export interface SubjectOption {
    subjectId: string;
    name: string;
}

export async function searchSubjects(
    kind: 'partner' | 'company',
    search: string,
): Promise<SubjectOption[]> {
    const data = await adminApi(SalesPlanSubjectOptionsDocument, { kind, search: search.trim() });
    return data.salesPlanSubjectOptions;
}

// Only the mentioned lines are touched; removing a line takes its descendants with it.
export async function changeLinesUnder(
    versionId: string,
    parentLineId: string,
    upserts: SalesPlanLineUpsertInput[],
    removeLineIds: string[],
): Promise<void> {
    await adminApi(ChangeSalesPlanLinesUnderDocument, {
        versionId,
        parentLineId,
        upserts,
        removeLineIds,
    });
}
