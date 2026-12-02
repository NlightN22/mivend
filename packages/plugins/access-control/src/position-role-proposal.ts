import { matchingKeywordRules, PositionRoleRule } from './position-role-resolution';

export const DEFAULT_KEYWORD_PRIORITY = 100;

export interface AdministratorHolding {
    administratorId: string;
    positionErpId: string;
    positionName: string;
    roleCodes: string[];
}

export interface PositionOption {
    erpId: string;
    name: string;
}

export interface RoleVote {
    roleCode: string;
    count: number;
}

export interface ExactProposal {
    positionErpId: string;
    name: string;
    roleCode: string;
    holderCount: number;
    agreeCount: number;
    currentRoleCode: string | null;
}

export interface ProposalConflict {
    positionErpId: string;
    name: string;
    holderCount: number;
    votes: RoleVote[];
}

export interface KeywordCandidate {
    keyword: string;
    roleCode: string;
    priority: number;
    holderCount: number;
    agreeCount: number;
    matchCount: number;
    ambiguousCount: number;
}

export interface PositionRoleProposal {
    positions: ExactProposal[];
    conflicts: ProposalConflict[];
    keywords: KeywordCandidate[];
}

function tally<K>(entries: Array<[K, string]>): Map<K, Map<string, number>> {
    const result = new Map<K, Map<string, number>>();
    for (const [key, role] of entries) {
        const votes = result.get(key) ?? new Map<string, number>();
        votes.set(role, (votes.get(role) ?? 0) + 1);
        result.set(key, votes);
    }
    return result;
}

function sortedVotes(votes: Map<string, number>): RoleVote[] {
    return [...votes].map(([roleCode, count]) => ({ roleCode, count })).sort(byCount);
}

function byCount(a: RoleVote, b: RoleVote): number {
    return b.count - a.count || a.roleCode.localeCompare(b.roleCode);
}

// A role wins only with more than half of the voters; anything else is a disagreement.
function majority(votes: RoleVote[], voters: number): RoleVote | null {
    return votes.length > 0 && votes[0].count * 2 > voters ? votes[0] : null;
}

function firstWord(name: string): string | null {
    return name.trim().toLowerCase().split(/\s+/)[0] || null;
}

function exactPart(
    holdings: AdministratorHolding[],
    rules: readonly PositionRoleRule[],
): Pick<PositionRoleProposal, 'positions' | 'conflicts'> {
    const positions: ExactProposal[] = [];
    const conflicts: ProposalConflict[] = [];
    const voters = new Map<string, Set<string>>();
    const names = new Map<string, string>();
    for (const h of holdings) {
        if (h.roleCodes.length === 0) continue;
        names.set(h.positionErpId, h.positionName);
        voters.set(
            h.positionErpId,
            (voters.get(h.positionErpId) ?? new Set()).add(h.administratorId),
        );
    }
    const votes = tally(
        holdings.flatMap(h => h.roleCodes.map((r): [string, string] => [h.positionErpId, r])),
    );
    for (const [positionErpId, perRole] of votes) {
        const sorted = sortedVotes(perRole);
        const holderCount = voters.get(positionErpId)?.size ?? 0;
        const winner = majority(sorted, holderCount);
        const name = names.get(positionErpId) ?? positionErpId;
        const current = rules.find(r => r.kind === 'position' && r.positionErpId === positionErpId);
        if (!winner) {
            conflicts.push({ positionErpId, name, holderCount, votes: sorted });
        } else if (current?.roleCode !== winner.roleCode) {
            positions.push({
                positionErpId,
                name,
                roleCode: winner.roleCode,
                holderCount,
                agreeCount: winner.count,
                currentRoleCode: current?.roleCode ?? null,
            });
        }
    }
    const byName = (a: { name: string }, b: { name: string }): number =>
        a.name.localeCompare(b.name);
    return { positions: positions.sort(byName), conflicts: conflicts.sort(byName) };
}

function keywordPart(
    holdings: AdministratorHolding[],
    allPositions: readonly PositionOption[],
    rules: readonly PositionRoleRule[],
): KeywordCandidate[] {
    const existing = new Set(rules.flatMap(r => (r.keyword ? [r.keyword] : [])));
    const entries = holdings.flatMap(h => {
        const word = firstWord(h.positionName);
        return word ? h.roleCodes.map((r): [string, string] => [word, r]) : [];
    });
    const holders = new Map<string, Set<string>>();
    for (const h of holdings) {
        const word = firstWord(h.positionName);
        if (word && h.roleCodes.length > 0) {
            holders.set(word, (holders.get(word) ?? new Set()).add(h.administratorId));
        }
    }
    const drafts: Array<{
        keyword: string;
        roleCode: string;
        holderCount: number;
        agreeCount: number;
    }> = [];
    for (const [keyword, perRole] of tally(entries)) {
        if (existing.has(keyword)) continue;
        const holderCount = holders.get(keyword)?.size ?? 0;
        const winner = majority(sortedVotes(perRole), holderCount);
        if (winner)
            drafts.push({
                keyword,
                roleCode: winner.roleCode,
                holderCount,
                agreeCount: winner.count,
            });
    }
    return drafts
        .map(d => coverage(d, drafts, allPositions, rules))
        .sort((a, b) => a.keyword.localeCompare(b.keyword));
}

function coverage(
    draft: { keyword: string; roleCode: string; holderCount: number; agreeCount: number },
    drafts: Array<{ keyword: string; roleCode: string }>,
    allPositions: readonly PositionOption[],
    rules: readonly PositionRoleRule[],
): KeywordCandidate {
    const others: PositionRoleRule[] = [
        ...rules,
        ...drafts
            .filter(d => d.keyword !== draft.keyword)
            .map((d, i) => ({
                id: `draft-${i}`,
                kind: 'keyword' as const,
                positionErpId: null,
                keyword: d.keyword,
                roleCode: d.roleCode,
                priority: DEFAULT_KEYWORD_PRIORITY,
            })),
    ].filter(r => r.roleCode !== draft.roleCode);
    const matched = allPositions.filter(p => p.name.toLowerCase().includes(draft.keyword));
    const ambiguousCount = matched.filter(
        p =>
            matchingKeywordRules(p.name, others).length > 0 ||
            others.some(r => r.kind === 'position' && r.positionErpId === p.erpId),
    ).length;
    return {
        ...draft,
        priority: DEFAULT_KEYWORD_PRIORITY,
        matchCount: matched.length,
        ambiguousCount,
    };
}

export function proposePositionRoles(
    holdings: AdministratorHolding[],
    allPositions: readonly PositionOption[],
    rules: readonly PositionRoleRule[],
): PositionRoleProposal {
    return { ...exactPart(holdings, rules), keywords: keywordPart(holdings, allPositions, rules) };
}
