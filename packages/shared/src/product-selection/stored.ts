import type { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';

import { getManyBounded } from '../bounded-read';

// A rule that was closed on or before its own start never applied (void).
const APPLIES = '("r"."validTo" IS NULL OR "r"."validTo" > "r"."validFrom")';
export const RULE_HISTORY_CEILING = 2_000;

function ownedRules<T extends ObjectLiteral>(
    repo: Repository<T>,
    ownerColumn: string,
    ownerId: number,
): SelectQueryBuilder<T> {
    return repo
        .createQueryBuilder('r')
        .where(`"r"."${ownerColumn}" = :ownerId`, { ownerId })
        .andWhere(APPLIES);
}

// The rules of one owner that apply on the day or later: what a change from that day and the lists read.
export function rulesFrom<T extends ObjectLiteral>(
    repo: Repository<T>,
    ownerColumn: string,
    ownerId: number,
    day: string,
): Promise<T[]> {
    return getManyBounded(
        ownedRules(repo, ownerColumn, ownerId)
            .andWhere('("r"."validTo" IS NULL OR "r"."validTo" > :day)', { day })
            .orderBy('"r"."validFrom"', 'ASC')
            .addOrderBy('"r"."id"', 'ASC'),
        RULE_HISTORY_CEILING,
    );
}

// Closed rules included: the newest ones, oldest first.
export async function ruleHistory<T extends ObjectLiteral>(
    repo: Repository<T>,
    ownerColumn: string,
    ownerId: number,
): Promise<T[]> {
    const rows = await ownedRules(repo, ownerColumn, ownerId)
        .orderBy('"r"."validFrom"', 'DESC')
        .addOrderBy('"r"."id"', 'DESC')
        .take(RULE_HISTORY_CEILING)
        .getMany();
    return rows.reverse();
}

export function everApplied<T extends ObjectLiteral>(
    repo: Repository<T>,
    ownerColumn: string,
    ownerId: number,
): Promise<boolean> {
    return ownedRules(repo, ownerColumn, ownerId).getExists();
}
