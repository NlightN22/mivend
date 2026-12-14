import type { CommitmentHolder } from '../entities/partner-commitment.entity';
import type { PartnerCounterparty } from '../entities/partner-counterparty.entity';

// `links[i]` are those of holder i, the current partner last; each counts only while its partner held the commitment.
export function lineageLinks(
    lineage: readonly CommitmentHolder[],
    links: ReadonlyArray<readonly PartnerCounterparty[]>,
): PartnerCounterparty[] {
    return links.flatMap((own, index) => {
        const since = index === 0 ? null : lineage[index - 1].until;
        const until = lineage[index]?.until ?? null;
        return own.flatMap(link => {
            const validFrom = since && since > link.validFrom ? since : link.validFrom;
            const validTo =
                until && (link.validTo === null || until < link.validTo) ? until : link.validTo;
            return validTo !== null && validFrom >= validTo
                ? []
                : [{ ...link, validFrom, validTo }];
        });
    });
}
