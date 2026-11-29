// Runs the tasks with at most `limit` in flight; the results keep the order of the tasks and the first failure rejects.
export async function mapLimit<T>(
    tasks: ReadonlyArray<() => Promise<T>>,
    limit: number,
): Promise<T[]> {
    const results: T[] = new Array(tasks.length);
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < tasks.length) {
            const index = next++;
            results[index] = await tasks[index]();
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    return results;
}
