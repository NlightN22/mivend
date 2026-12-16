export interface SweepLimits {
    maxLinks: number;
    maxPartners: number;
}

export interface PartnerBlocker {
    partnerId: number;
    reasons: string[];
}

export interface StopInput {
    links: number;
    partners: number;
    activeLinkCounterparties: number[];
    blocked: PartnerBlocker[];
}

export interface PageResult {
    nextCursor: number | null;
}

export function ceilingStop(
    counts: { links: number; partners: number },
    limits: SweepLimits,
): string | null {
    if (counts.links > limits.maxLinks)
        return `ceiling: ${counts.links} links exceed --max-links ${limits.maxLinks}`;
    if (counts.partners > limits.maxPartners)
        return `ceiling: ${counts.partners} partners exceed --max-partners ${limits.maxPartners}`;
    return null;
}

// First failing rule wins; ceilings run before the blocker facts so the guard query stays bounded.
export function stopReason(input: StopInput, limits: SweepLimits): string | null {
    if (input.activeLinkCounterparties.length > 0)
        return `active-counterparty-in-close-list: ${input.activeLinkCounterparties.slice(0, 10).join(',')}`;
    const ceiling = ceilingStop(input, limits);
    if (ceiling) return ceiling;
    if (input.blocked.length > 0) {
        const sample = input.blocked
            .slice(0, 10)
            .map(b => `${b.partnerId}(${b.reasons.join('+')})`)
            .join(',');
        return `partner-attached: ${input.blocked.length} partner(s) ${sample}`;
    }
    return null;
}

export async function collectPages<R extends PageResult>(
    fetchPage: (cursor: number | undefined) => Promise<R>,
): Promise<R[]> {
    const pages: R[] = [];
    let cursor: number | undefined;
    for (;;) {
        const page = await fetchPage(cursor);
        pages.push(page);
        if (page.nextCursor === null) return pages;
        if (cursor !== undefined && page.nextCursor <= cursor)
            throw new Error(`Sweep cursor did not advance past ${cursor}`);
        cursor = page.nextCursor;
    }
}
