import { toAlphaCurrency } from 'shared';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { SettlementDocument } from './entities/settlement-document.entity';
import { capOverdue, paymentStatusOf, summariseOverdue } from './settlement-aging';
import { AGING_CTE, ORDER_REFS_SQL, escapeLike } from './settlement-shop.sql';
import type {
    CounterpartyOverdue,
    OverdueDocument,
    SettlementBalanceCard,
    SettlementDocumentFilter,
    SettlementDocumentPage,
    SettlementDocumentRow,
    SettlementHiddenSummary,
    SettlementOrderRef,
} from './settlement-shop.types';
import { statementScope } from './settlement-statement-scope';
import {
    CATEGORY_SQL,
    customerUnpostedSql,
    customerVisibleSql,
    normalizeCategory,
} from './settlement-visibility';

const MAX_PAGE = 100;

type Row = Record<string, unknown>;

@Injectable()
export class SettlementShopService {
    constructor(private readonly connection: TransactionalConnection) {}

    private query(ctx: RequestContext, sql: string, params: unknown[]): Promise<Row[]> {
        return this.connection.getRepository(ctx, SettlementDocument).query(sql, params);
    }

    async balanceCards(
        ctx: RequestContext,
        counterpartyId: string,
        filter: Pick<SettlementDocumentFilter, 'contractId' | 'organizationId'> = {},
    ): Promise<SettlementBalanceCard[]> {
        const rows = await this.query(
            ctx,
            // Grouped once per contract: a subquery per balance row rescans every aged document.
            `WITH ${AGING_CTE},
             aged_sum AS (SELECT org, ctr, SUM(open) FILTER (WHERE due < now()) AS overdue,
                    MIN(due) FILTER (WHERE open > 0 AND due < now()) AS oldest
                FROM aged GROUP BY org, ctr),
             ent_sum AS (SELECT org, ctr, SUM(amt) AS total FROM ent GROUP BY org, ctr)
             SELECT bal.org AS "organizationErpId", bal.ctr AS "contractId", bal.currency,
                bal.delay AS "termDays", bal.indiv AS "individualTerm",
                bal.ob AS "openingBalance", bal.cb AS "closingBalance", bal.cname AS "contractName", bal.cust,
                org."legalName" AS "organizationName",
                COALESCE(a.overdue, 0) AS overdue,
                a.oldest AS "oldestOverdueDue",
                bal.cb - bal.ob - COALESCE(t.total, 0) AS unexplained
             FROM bal LEFT JOIN organization_requisites org ON org."erpId" = bal.org
             LEFT JOIN aged_sum a ON a.org = bal.org AND a.ctr = bal.ctr
             LEFT JOIN ent_sum t ON t.org = bal.org AND t.ctr = bal.ctr
             ORDER BY bal.org, bal.ctr`,
            [counterpartyId],
        );
        return rows
            .map(
                (b): SettlementBalanceCard => ({
                    organizationId: String(b.organizationErpId),
                    organizationName: (b.organizationName as string | null) ?? null,
                    contractId: b.cust ? ((b.contractId as string | null) ?? null) : null,
                    contractName: b.cust ? ((b.contractName as string | null) ?? null) : null,
                    currency: toAlphaCurrency(String(b.currency)),
                    openingBalance: Number(b.openingBalance),
                    currentBalance: Number(b.closingBalance),
                    overdue: capOverdue(Number(b.overdue), Number(b.closingBalance)),
                    oldestOverdueDue: b.oldestOverdueDue
                        ? new Date(b.oldestOverdueDue as string)
                        : null,
                    unexplained: Number(b.unexplained),
                    termDays: b.termDays === null ? null : Number(b.termDays),
                    individualTerm: b.individualTerm === true,
                }),
            )
            .filter(
                c =>
                    (!filter.contractId || c.contractId === filter.contractId) &&
                    (!filter.organizationId || c.organizationId === filter.organizationId),
            );
    }

    async overdue(ctx: RequestContext, counterpartyId: string): Promise<CounterpartyOverdue> {
        return summariseOverdue(
            await this.balanceCards(ctx, counterpartyId),
            new Date(),
            ctx.channel.defaultCurrencyCode,
        );
    }

    // Documents still unpaid at least a full day after their due date, oldest first; the caller bounds `take`.
    async overdueDocuments(
        ctx: RequestContext,
        counterpartyId: string,
        take: number,
        contractId?: string,
    ): Promise<OverdueDocument[]> {
        const rows = await this.query(
            ctx,
            `WITH ${AGING_CTE}
             SELECT d.number, d.date, aged.due, e.currency, aged.open
             FROM aged JOIN settlement_document_entry e ON e.id = aged.id
             JOIN settlement_document d ON d.id = e."documentId"
             WHERE aged.open > 0 AND aged.due <= now() - interval '1 day'
                AND ($3::text IS NULL OR aged.ctr = $3)
             ORDER BY aged.due ASC, e.id ASC LIMIT $2`,
            [counterpartyId, Math.min(Math.max(take, 1), MAX_PAGE + 1), contractId ?? null],
        );
        return rows.map(r => ({
            number: String(r.number),
            date: new Date(r.date as string),
            dueDate: new Date(r.due as string),
            currency: toAlphaCurrency(String(r.currency)),
            openAmount: Number(r.open),
        }));
    }

    async documents(
        ctx: RequestContext,
        counterpartyId: string,
        filter: SettlementDocumentFilter,
        skip: number,
        take: number,
    ): Promise<SettlementDocumentPage> {
        const { params, bind, where: scope } = statementScope(counterpartyId, filter);
        const where = [...scope, customerVisibleSql('d', 't')];
        if (filter.search?.trim()) {
            const term = bind(`%${escapeLike(filter.search.trim())}%`);
            where.push(`(d.number ILIKE ${term} ESCAPE '\\' OR EXISTS (
                SELECT 1 FROM settlement_order_link l LEFT JOIN "order" o ON o.id = l."orderId"
                WHERE l."entryId" = e.id AND (l."orderErpId" ILIKE ${term} ESCAPE '\\'
                    OR (o."customFieldsCounterpartyid" = e."counterpartyId"
                        AND o.code ILIKE ${term} ESCAPE '\\'))))`);
        }
        if (filter.category) where.push(`${CATEGORY_SQL} = ${bind(filter.category)}`);
        if (filter.overdueOnly) where.push('aged.open > 0 AND aged.due < now()');
        if (filter.unpaidOnly) where.push('aged.open > 0');
        const from = `FROM settlement_document_entry e
            JOIN settlement_document d ON d.id = e."documentId"
            LEFT JOIN settlement_document_type t ON t."documentType" = d."documentType" AND NOT t."isDeleted"
            JOIN contract c ON c.id::text = e."contractId"
            LEFT JOIN organization_requisites org ON org."erpId" = e."organizationErpId"
            LEFT JOIN bal ON bal.org = e."organizationErpId"
                AND bal.ctr = e."contractId"
            LEFT JOIN aged ON aged.id = e.id
            WHERE ${where.join(' AND ')}`;
        const [{ total }] = await this.query(
            ctx,
            `WITH ${AGING_CTE} SELECT COUNT(*)::int AS total ${from}`,
            params,
        );
        const limit = Math.min(Math.max(take, 1), MAX_PAGE);
        const rows = await this.query(
            ctx,
            `WITH ${AGING_CTE}
             SELECT e.id AS "entryId", d."documentType", COALESCE(t.label, d."documentTypeLabel") AS "documentTypeLabel",
                ${CATEGORY_SQL} AS category, d.number, d.date,
                e."organizationErpId", org."legalName" AS "organizationName", e."contractId",
                c.name AS "contractName", e.currency, e."amountMinor", e."dueDate",
                aged.open AS "open", aged.due AS "agedDue", (bal.org IS NOT NULL) AS "hasBalance",
                ${ORDER_REFS_SQL} AS orders
             ${from}
             ORDER BY d.date DESC, e.id DESC LIMIT ${bind(limit)} OFFSET ${bind(Math.max(skip, 0))}`,
            params,
        );
        const now = new Date();
        return {
            items: rows.map(r => this.toRow(r, now)),
            totalItems: Number(total),
            hiddenSummary: await this.hiddenSummary(ctx, counterpartyId, filter),
        };
    }

    private async hiddenSummary(
        ctx: RequestContext,
        counterpartyId: string,
        filter: SettlementDocumentFilter,
    ): Promise<SettlementHiddenSummary[]> {
        const { params, where } = statementScope(counterpartyId, filter);
        const rows = await this.query(
            ctx,
            `SELECT e.currency, COUNT(DISTINCT d.id)::int AS count, SUM(e."amountMinor") AS net
             FROM settlement_document_entry e
             JOIN settlement_document d ON d.id = e."documentId"
             LEFT JOIN settlement_document_type t ON t."documentType" = d."documentType" AND NOT t."isDeleted"
             JOIN contract c ON c.id::text = e."contractId"
             WHERE ${[...where, customerUnpostedSql('d', 't')].join(' AND ')}
             GROUP BY e.currency ORDER BY e.currency`,
            params,
        );
        return rows.map(r => ({
            currency: toAlphaCurrency(String(r.currency)),
            count: Number(r.count),
            netAmount: Number(r.net),
        }));
    }

    private toRow(r: Row, now: Date): SettlementDocumentRow {
        const amount = Number(r.amountMinor);
        const due = r.dueDate ?? r.agedDue;
        const dueDate = due ? new Date(due as string) : null;
        const open = r.open == null ? null : Number(r.open);
        const orders = (r.orders as Row[]).map(
            (o): SettlementOrderRef => ({
                orderId: o.orderId == null ? null : String(o.orderId),
                orderCode: (o.orderCode as string | null) ?? null,
                orderErpId: String(o.orderErpId),
                amount: Number(o.amount),
            }),
        );
        return {
            id: String(r.entryId),
            documentType: String(r.documentType),
            documentTypeLabel: String(r.documentTypeLabel),
            category: normalizeCategory(r.category as string),
            number: String(r.number),
            date: new Date(r.date as string),
            organizationId: String(r.organizationErpId),
            organizationName: (r.organizationName as string | null) ?? null,
            contractId: (r.contractId as string | null) ?? null,
            contractName: (r.contractName as string | null) ?? null,
            currency: toAlphaCurrency(String(r.currency)),
            amount,
            dueDate,
            paymentStatus: paymentStatusOf(amount, r.hasBalance ? open : null, dueDate, now),
            openAmount: r.hasBalance ? open : null,
            orders,
        };
    }
}
