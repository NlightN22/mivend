interface ListPlanner {
    planAll(): Promise<{ recipients: number; queued: number }>;
}

// The two list kinds of the daily pass are independent: one that fails must not stop the other.
export async function planTaskLists(
    unassigned: ListPlanner,
    gains: ListPlanner,
): Promise<Record<'unassigned' | 'gains', { recipients: number; queued: number }>> {
    const [first, second] = await Promise.allSettled([unassigned.planAll(), gains.planAll()]);
    if (first.status === 'rejected') throw first.reason;
    if (second.status === 'rejected') throw second.reason;
    return { unassigned: first.value, gains: second.value };
}
