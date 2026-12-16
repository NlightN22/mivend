import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { readOverlapItem } from './rebate-overlap-documents';
import type { OverlapMode, OverlapPolicy } from './rebate-overlap-policy';
import type { OverlapDocumentKind, OverlapItem } from './rebate-overlap-types';

export const APPROVED_OVERLAP_CEILING = 100;

export interface DocumentRef {
    kind: OverlapDocumentKind;
    uuid: string;
}

export interface GoverningOverlap {
    uuid: string;
    number: string;
    items: OverlapItem[];
    policy: OverlapPolicy;
}

interface Row {
    uuid: string;
    number: string;
    mode: OverlapMode;
    capPercent: string | null;
    priority: string[];
    items: OverlapItem[];
}

const APPROVED_SQL = `SELECT uuid, number, mode, "capPercent"::text AS "capPercent", priority, items FROM rebate_overlap_approval
     WHERE "partnerUuid" = $1 AND status = 'approved' ORDER BY id DESC`;

const sameDocument = (item: OverlapItem, ref: DocumentRef): boolean =>
    item.kind === ref.kind && item.uuid === ref.uuid;

async function approvedOf(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
): Promise<Row[]> {
    return ctxQueryBounded<Row>(
        connection,
        ctx,
        APPROVED_SQL,
        [partnerUuid],
        APPROVED_OVERLAP_CEILING,
    );
}

// An item still describes its document only while the stamp matches: a changed document needs a new approval.
async function unchanged(
    connection: TransactionalConnection,
    ctx: RequestContext,
    item: OverlapItem,
): Promise<boolean> {
    const current = await readOverlapItem(connection, ctx, item.kind, item.uuid);
    return current !== null && current.stamp === item.stamp;
}

// The latest approved overlap that holds the document as it is now, or null: the document is then paid under its own terms.
export async function governingOverlap(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
    own: DocumentRef,
): Promise<GoverningOverlap | null> {
    for (const row of await approvedOf(connection, ctx, partnerUuid)) {
        const item = row.items.find(i => sameDocument(i, own));
        if (!item || !(await unchanged(connection, ctx, item))) continue;
        return {
            uuid: row.uuid,
            number: row.number,
            items: row.items,
            policy: {
                mode: row.mode,
                capPercent: row.capPercent === null ? null : Number(row.capPercent),
                priority: row.priority,
            },
        };
    }
    return null;
}

// True when an approved overlap holds both documents as they are now.
export async function overlapCovered(
    connection: TransactionalConnection,
    ctx: RequestContext,
    partnerUuid: string,
    a: DocumentRef,
    b: DocumentRef,
): Promise<boolean> {
    for (const row of await approvedOf(connection, ctx, partnerUuid)) {
        const first = row.items.find(i => sameDocument(i, a));
        const second = row.items.find(i => sameDocument(i, b));
        if (!first || !second) continue;
        if (
            (await unchanged(connection, ctx, first)) &&
            (await unchanged(connection, ctx, second))
        ) {
            return true;
        }
    }
    return false;
}
