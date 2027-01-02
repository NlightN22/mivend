export type PlanErrorReason = { key: string } | { text: string };

const KNOWN: ReadonlyArray<readonly [RegExp, string]> = [
    [/already has a plan for this month/i, 'salesPlans.create.errors.modelHasPlan'],
    [/already has a plan for this period/i, 'salesPlans.create.errors.departmentHasPlan'],
];

// Known server refusals are translated here; any other server message is shown as it came.
export function planErrorReason(error: unknown): PlanErrorReason | null {
    if (!(error instanceof Error) || !error.message) return null;
    const code = (error as { code?: string }).code ?? '';
    for (const [pattern, key] of KNOWN) {
        if (pattern.test(error.message) || pattern.test(code)) return { key };
    }
    return { text: error.message };
}
