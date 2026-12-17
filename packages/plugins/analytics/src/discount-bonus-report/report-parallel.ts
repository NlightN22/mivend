// Runs the calls with at most `limit` in flight; answers keep the order of the inputs and the first failure rejects and no further call starts.
export async function runBounded<I, O>(
    items: readonly I[],
    limit: number,
    run: (item: I) => Promise<O>,
): Promise<O[]> {
    const answers: O[] = new Array(items.length);
    let next = 0;
    let failed = false;
    const worker = async (): Promise<void> => {
        while (!failed && next < items.length) {
            const index = next++;
            try {
                answers[index] = await run(items[index]);
            } catch (error) {
                failed = true;
                throw error;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return answers;
}
