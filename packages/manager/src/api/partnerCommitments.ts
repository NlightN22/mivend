import { adminApi } from './client';
import {
    PartnerCommitmentSummariesDocument,
    type PartnerCommitmentSummariesQuery,
} from './generated/graphql';

export type PartnerCommitmentSummary =
    PartnerCommitmentSummariesQuery['partnerCommitmentSummaries'][number];

const SERVER_MAX_IDS = 50;

// A page is one query; a page larger than the server bound is split, never truncated.
export async function fetchPartnerCommitments(
    partnerIds: readonly string[],
): Promise<Map<string, PartnerCommitmentSummary>> {
    const chunks: string[][] = [];
    for (let from = 0; from < partnerIds.length; from += SERVER_MAX_IDS)
        chunks.push(partnerIds.slice(from, from + SERVER_MAX_IDS));
    const pages = await Promise.all(
        chunks.map(
            async partnerIds =>
                (await adminApi(PartnerCommitmentSummariesDocument, { partnerIds }))
                    .partnerCommitmentSummaries,
        ),
    );
    return new Map(pages.flat().map(row => [String(row.partnerId), row]));
}
