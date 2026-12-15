// Runs the calls with at most `limit` in flight; answers keep the order of the inputs and the first failure rejects.
export async function runBounded<I, O>(
    items: readonly I[],
    limit: number,
    run: (item: I) => Promise<O>,
): Promise<O[]> {
    const answers: O[] = new Array(items.length);
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < items.length) {
            const index = next++;
            answers[index] = await run(items[index]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return answers;
}
