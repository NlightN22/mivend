import { assertFilterValues } from 'shared';

export interface BatchListOptions {
    take?: number | null;
    skip?: number | null;
    sort?: { field: string; direction: string } | null;
    filter?: {
        operationTypes?: string[] | null;
        excludeOperationTypes?: string[] | null;
        // Pinned by the history view chip; the picker uses the lists below.
        status?: string | null;
        statuses?: string[] | null;
        excludeStatuses?: string[] | null;
        createdById?: string | null;
        createdByIds?: string[] | null;
        excludeCreatedByIds?: string[] | null;
        numberPrefix?: string | null;
        createdFrom?: Date | null;
        createdTo?: Date | null;
    } | null;
}

export const SORT_COLUMNS: Record<string, string> = {
    createdAt: 'b."createdAt"',
    number: 'b.number',
    operationType: 'b."operationType"',
    status: 'b.status',
};

// Operation types come first: a batch of a type the viewer may not run is never reachable.
export function buildBatchWhere(
    allowedTypes: string[],
    options: BatchListOptions,
): { sql: string; params: unknown[] } {
    const params: unknown[] = [allowedTypes];
    const clauses = [`b."operationType" = ANY($1::text[])`, `b.status <> 'draft'`];
    const add = (sql: string, value: unknown): void => {
        params.push(value);
        clauses.push(sql.split('?').join(`$${params.length}`));
    };
    const f = options.filter ?? {};
    assertFilterValues(
        f.operationTypes,
        f.excludeOperationTypes,
        f.statuses,
        f.excludeStatuses,
        f.createdByIds,
        f.excludeCreatedByIds,
    );
    if (f.operationTypes?.length) add(`b."operationType" = ANY(?::text[])`, f.operationTypes);
    if (f.excludeOperationTypes?.length)
        add(`NOT (b."operationType" = ANY(?::text[]))`, f.excludeOperationTypes);
    if (f.statuses?.length) add(`b.status = ANY(?::text[])`, f.statuses);
    if (f.excludeStatuses?.length) add(`NOT (b.status = ANY(?::text[]))`, f.excludeStatuses);
    if (f.status) add(`b.status = ?`, f.status);
    if (f.createdById) add(`b."createdById" = ?`, f.createdById);
    if (f.createdByIds?.length) add(`b."createdById" = ANY(?::text[])`, f.createdByIds);
    if (f.excludeCreatedByIds?.length)
        add(
            `(b."createdById" IS NULL OR NOT (b."createdById" = ANY(?::text[])))`,
            f.excludeCreatedByIds,
        );
    if (f.createdFrom) add(`b."createdAt" >= ?`, f.createdFrom);
    if (f.createdTo) add(`b."createdAt" < ?`, f.createdTo);
    if (f.numberPrefix) {
        add(
            `left(b.number::text, char_length(?::text)) = ?::text`,
            f.numberPrefix.replace(/\D/g, ''),
        );
    }
    return { sql: clauses.join(' AND '), params };
}
