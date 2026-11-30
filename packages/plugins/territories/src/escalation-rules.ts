import type { EscalationLevel } from './settings-rules';

export interface EscalationCandidate {
    counterpartyId: number;
    departmentErpId: string | null;
    level: Exclude<EscalationLevel, 0>;
}

export interface EscalationRecipients {
    // Department head administrator ids by the department ERP id.
    heads: ReadonlyMap<string, readonly string[]>;
    directors: readonly string[];
}

export interface EscalationDigest {
    recipientId: string;
    level: 1 | 2;
    departmentErpId: string | null;
    counterpartyIds: number[];
}

export function recipientsOf(
    candidate: EscalationCandidate,
    recipients: EscalationRecipients,
): readonly string[] {
    if (candidate.level === 2) return recipients.directors;
    return candidate.departmentErpId ? (recipients.heads.get(candidate.departmentErpId) ?? []) : [];
}

// A candidate nobody can be told about is left out, so it is tried again once a head exists.
export function notifiable<T extends EscalationCandidate>(
    candidates: readonly T[],
    recipients: EscalationRecipients,
): T[] {
    return candidates.filter(candidate => recipientsOf(candidate, recipients).length > 0);
}

// One notice per recipient, level and department, not one per counterparty.
export function buildDigests(
    candidates: readonly EscalationCandidate[],
    recipients: EscalationRecipients,
): EscalationDigest[] {
    const digests = new Map<string, EscalationDigest>();
    for (const candidate of candidates) {
        for (const recipientId of recipientsOf(candidate, recipients)) {
            const key = `${recipientId}|${candidate.level}|${candidate.departmentErpId ?? ''}`;
            const digest = digests.get(key) ?? {
                recipientId,
                level: candidate.level,
                departmentErpId: candidate.departmentErpId,
                counterpartyIds: [],
            };
            digest.counterpartyIds.push(candidate.counterpartyId);
            digests.set(key, digest);
        }
    }
    return [...digests.values()];
}
