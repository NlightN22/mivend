// The card of an approval in the service, built from the stored approval id and the configured service base URL.
export function approvalCardUrl(
    baseUrl: string | undefined,
    approvalId: string | null | undefined,
): string | null {
    if (!baseUrl || !approvalId) return null;
    try {
        return new URL(`/approvals/${encodeURIComponent(approvalId)}`, baseUrl).toString();
    } catch {
        return null;
    }
}
