// Null once the budget is spent; the abandoned read finishes on its own.
export async function withinBudget<T>(
    read: Promise<T>,
    budgetMs: number,
    onTimeout: () => void,
): Promise<T | null> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>(resolve => {
        timer = setTimeout(() => {
            onTimeout();
            resolve(null);
        }, budgetMs);
    });
    try {
        return await Promise.race([read, late]);
    } finally {
        clearTimeout(timer);
    }
}
