// Contract limits change through the partner credit request; the contract opens as a line of it.
export const creditChangeLocation = (
    partnerId: string,
    contractId: string,
): { path: string; query: Record<string, string> } => ({
    path: `/partners/${partnerId}`,
    query: { tab: 'finance', creditContract: contractId },
});
