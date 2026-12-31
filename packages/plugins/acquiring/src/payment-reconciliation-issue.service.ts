import { Injectable } from '@nestjs/common';
import { getPageAndCount } from 'shared';
import { PaginatedList, RequestContext, TransactionalConnection } from '@vendure/core';
import { NotificationSender } from '@mivend/plugin-notification';

import { PAYMENT_RECONCILIATION_NOTIFICATION_TYPE } from './notification-types';
import { Counterparty } from '@mivend/plugin-counterparty';
import { IsNull } from 'typeorm';

import { ProformaInvoice } from './entities/proforma-invoice.entity';
import {
    PaymentReconciliationIssue,
    PaymentReconciliationIssueType,
} from './entities/payment-reconciliation-issue.entity';
import { ProformaInvoiceVisibilityService } from './proforma-invoice-visibility.service';

const OPEN_ISSUES_MAX_TAKE = 100;

export interface OpenPaymentReconciliationIssueListOptions {
    take?: number;
    skip?: number;
}

// Reported for a human to resolve; never auto-picks which system's value is correct.
// Deliberately minimal (report + list): resolution tooling is out of scope here.
@Injectable()
export class PaymentReconciliationIssueService {
    constructor(
        private connection: TransactionalConnection,
        private notificationSender: NotificationSender,
        private proformaInvoiceVisibilityService: ProformaInvoiceVisibilityService,
    ) {}

    async report(
        ctx: RequestContext,
        issueType: PaymentReconciliationIssueType,
        details: {
            proformaInvoiceId?: number;
            organizationId?: number;
            providerPaymentId?: string;
        },
    ): Promise<PaymentReconciliationIssue> {
        const repo = this.connection.getRepository(ctx, PaymentReconciliationIssue);
        // At-least-once redelivery of one bad event must not open a new issue each time.
        if (details.providerPaymentId) {
            const open = await repo.findOne({
                where: {
                    issueType,
                    status: 'open',
                    providerPaymentId: details.providerPaymentId,
                    proformaInvoiceId: details.proformaInvoiceId ?? IsNull(),
                },
            });
            if (open) return open;
        }
        const saved = await repo.save(
            repo.create({
                issueType,
                paymentId: null,
                proformaInvoiceId: details.proformaInvoiceId ?? null,
                organizationId: details.organizationId ?? null,
                providerPaymentId: details.providerPaymentId ?? null,
                erpDocumentId: null,
                expectedAmount: null,
                actualAmount: null,
                expectedCurrency: null,
                actualCurrency: null,
                detectedAt: new Date(),
                status: 'open',
                resolution: null,
            }),
        );

        // Called from webhook/inbox processing, so ctx has no signed-in administrator;
        // getCurrentAdministrator would return null, so notify every administrator instead.
        const proforma = details.proformaInvoiceId
            ? await this.connection
                  .getRepository(ctx, ProformaInvoice)
                  .findOne({ where: { id: details.proformaInvoiceId } })
            : null;
        await this.notificationSender.send(ctx, {
            recipientType: 'administrator-broadcast',
            kind: 'warning',
            sourceType: PAYMENT_RECONCILIATION_NOTIFICATION_TYPE,
            orderId: proforma?.orderId != null ? String(proforma.orderId) : null,
            counterpartyId: proforma ? String(proforma.counterpartyId) : null,
            sourceId: `${issueType}:${details.proformaInvoiceId ?? ''}:${details.organizationId ?? ''}:${details.providerPaymentId ?? ''}`,
            title: 'Payment/ERP drift detected',
            message: `${issueType} (proforma invoice ${details.proformaInvoiceId ?? 'n/a'})`,
        });

        return saved;
    }

    // Scoped via the proforma invoice->counterparty join; open issues are never auto-resolved here.
    // No proformaInvoiceId means no counterparty/branch: hidden from own/department, 'all'-scope only.
    async findOpen(
        ctx: RequestContext,
        options?: OpenPaymentReconciliationIssueListOptions,
    ): Promise<PaginatedList<PaymentReconciliationIssue>> {
        const take = Math.min(options?.take ?? 20, OPEN_ISSUES_MAX_TAKE);
        const skip = options?.skip ?? 0;

        const scope = await this.proformaInvoiceVisibilityService.resolveScope(ctx);
        const qb = this.connection
            .getRepository(ctx, PaymentReconciliationIssue)
            .createQueryBuilder('issue')
            .where('issue.status = :status', { status: 'open' });

        if (scope.kind !== 'all') {
            qb.innerJoin(
                ProformaInvoice,
                'proformaInvoice',
                'proformaInvoice.id = issue."proformaInvoiceId"',
            ).leftJoin(
                Counterparty,
                'counterparty',
                'counterparty.id = "proformaInvoice"."counterpartyId"',
            );
            this.proformaInvoiceVisibilityService.applyScope(
                qb,
                scope,
                'proformaInvoice',
                'counterparty',
                true,
            );
        }

        qb.orderBy('issue.detectedAt', 'DESC').addOrderBy('issue.id', 'DESC');
        return getPageAndCount(qb, take, skip);
    }
}
