import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanPart } from './entities/sales-plan-part.entity';
import type { SalesPlanPartDto } from './sales-plan-api.types';
import { partKindOf, type SubmitBlock } from './part-rules';

// A distribution part is the whole plan: its first line's name would mislead, so the caller passes null.
export function partDto(input: {
    line: SalesPlanLine;
    row: SalesPlanPart | undefined;
    versionId: number;
    block: SubmitBlock | null;
    anchorName: string | null;
}): SalesPlanPartDto {
    const { line, row, versionId, block, anchorName } = input;
    return {
        id: row ? String(row.id) : null,
        uuid: row?.uuid ?? null,
        number: row?.number ?? null,
        versionId: String(versionId),
        anchorLineId: String(line.id),
        kind: partKindOf(line.kind) as SalesPlanPartDto['kind'],
        anchorSubjectId: line.subjectId,
        anchorName,
        metric: line.metric,
        topLevel: line.parentLineId === null,
        revision: row?.revision ?? 0,
        status: row?.status ?? 'draft',
        submittedAt: row?.submittedAt ?? null,
        decidedAt: row?.decidedAt ?? null,
        returnComment: row?.returnComment ?? null,
        canSubmit: block === null || block === 'SUBMITTED',
        blockedReason: block === 'SUBMITTED' ? null : block,
    };
}
