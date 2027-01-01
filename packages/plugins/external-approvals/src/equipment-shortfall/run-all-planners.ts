// Every planner runs even when an earlier one failed; the task still fails afterwards so the failure stays visible.
export async function runAllPlanners(
    planners: Record<string, () => Promise<unknown>>,
): Promise<Record<string, unknown>> {
    const results: Record<string, unknown> = {};
    const errors: string[] = [];
    for (const [name, run] of Object.entries(planners)) {
        try {
            results[name] = await run();
        } catch (error) {
            errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    if (errors.length > 0) throw new Error(errors.join('; '));
    return results;
}
