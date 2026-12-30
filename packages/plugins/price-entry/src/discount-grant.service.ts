import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    ForbiddenError,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { Brackets, In } from 'typeorm';
import { documentNumberSearchTerm, getPageAndCount } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { DiscountGrant } from './discount-grant.entity';
import { DiscountRule } from './discount-rule.entity';
import { EXPIRING_SOON_DAYS } from './discount-registry.service';
import { DiscountGrantWorkRequestService } from './discount-grant-work-request.service';
import { DocumentTemplateService } from './document-template.service';
import type { DiscountGrantRequestResult } from './discount-grant.types';
import {
    DiscountGrantForCustomer,
    DiscountGrantInput,
    DiscountGrantsForCounterpartyOptions,
    RULE_PRICE_TYPE_ALLOWED_SQL,
    computeGrantStatus,
} from './discount-grant.types';

// A discount grant always needs approval; no direct-apply tier.
// See docs/ai/manager-portal-concept.md §4.1, item 2.
const EXPIRING_SOON_TOP_N = 50;

@Injectable()
export class DiscountGrantService {
    constructor(
        private connection: TransactionalConnection,
        private workRequests: DiscountGrantWorkRequestService,
        private templates: DocumentTemplateService,
    ) {}

    // Every grant is approved in the approvals service; no counterparties means a company-wide grant.
    async requestGrant(
        ctx: RequestContext,
        requested: DiscountGrantInput,
    ): Promise<DiscountGrantRequestResult> {
        if (!ctx.userHasPermissions([CustomPermission.RequestDiscountGrantApproval.Permission])) {
            throw new ForbiddenError();
        }
        const input = await this.templates.apply(ctx, 'special-terms', requested, 'submit');
        // A renewal must carry its own non-empty justification; pre-filling from the prior one is fine.
        // No algorithmic 'unchanged' check (unreliable for free text); the approver's review is the control.
        if (!input.justification || input.justification.trim().length === 0) {
            throw new UserInputError('justification is required to request a discount grant');
        }

        // Vendure's ID scalar coerces [ID!] input to a number under the default id strategy.
        // Stringify explicitly so it matches the string ids returned by counterparties().
        const counterpartyIds = (input.counterpartyIds ?? []).map(String);
        await this.workRequests.assertParties(ctx, counterpartyIds, input.partnerId, true);
        return this.workRequests.file(
            ctx,
            { ...input, percent: input.percent ?? 0 },
            counterpartyIds,
        );
    }

    // Must filter to grants applying to this customer: scopeType 'all' or matching counterparty id.
    // Server-side paginated: expired grants are never deleted, so the list grows unbounded.
    async findForCounterparty(
        ctx: RequestContext,
        counterpartyId: ID,
        options: DiscountGrantsForCounterpartyOptions = {},
    ): Promise<PaginatedList<DiscountGrantForCustomer>> {
        const take = options.take ?? 50;
        const skip = options.skip ?? 0;
        // Reuse one `now` for both the SQL status filter and computeGrantStatus() per row.
        // Otherwise a grant can flip sides of the threshold between the filter query and its label.
        const now = new Date();

        const qb = this.connection
            .getRepository(ctx, DiscountGrant)
            .createQueryBuilder('grant')
            .leftJoinAndSelect('grant.counterparties', 'counterparty')
            .where(
                new Brackets(qb2 => {
                    qb2.where('grant.scopeType = :all', { all: 'all' }).orWhere(
                        'counterparty.id = :counterpartyId',
                        { counterpartyId },
                    );
                }),
            )
            .andWhere('grant.frozenAt IS NULL');

        if (options.allowedPriceTypeCodes) {
            qb.andWhere(RULE_PRICE_TYPE_ALLOWED_SQL, {
                allowedPriceTypeCodes: options.allowedPriceTypeCodes.length
                    ? options.allowedPriceTypeCodes
                    : [''],
            });
        }
        if (options.search) {
            qb.andWhere('grant.number ILIKE :search', {
                search: documentNumberSearchTerm(options.search),
            });
        }
        if (options.status) {
            const soon = new Date(now.getTime() + EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000);
            if (options.status === 'expired') {
                qb.andWhere('grant.validTo < :now', { now });
            } else if (options.status === 'expiring-soon') {
                qb.andWhere('grant.validTo >= :now AND grant.validTo < :soon', { now, soon });
            } else {
                qb.andWhere('grant.validTo >= :soon', { soon });
            }
        }

        // Plain getCount() is safe: the counterparty left-join never multiplies rows here.
        // Company-wide grants join as one NULL row; the WHERE narrows scoped grants to one counterparty.
        const totalItems = await qb.getCount();

        const grants = await qb
            .orderBy('grant.validTo', 'DESC')
            .addOrderBy('grant.id', 'DESC')
            .skip(skip)
            .take(take)
            .getMany();

        if (grants.length === 0) return { items: [], totalItems };

        const ruleIds = [...new Set(grants.map(g => g.discountRuleId))];
        const rules = await this.connection
            .getRepository(ctx, DiscountRule)
            .findBy({ id: In(ruleIds) });
        const ruleById = new Map(rules.map(r => [String(r.id), r]));

        const items = grants
            .map(grant => {
                const rule = ruleById.get(grant.discountRuleId);
                if (!rule) return null;
                return {
                    id: grant.id,
                    number: grant.number,
                    createdAt: grant.createdAt,
                    facetValueCode: rule.facetValueCode,
                    percent: rule.percent,
                    benefitType: rule.benefitType,
                    fixedPrice: rule.fixedPrice,
                    currencyCode: rule.currencyCode,
                    validTo: grant.validTo,
                    scopeType: grant.scopeType,
                    status: computeGrantStatus(grant.validTo, now),
                };
            })
            .filter((g): g is DiscountGrantForCustomer => g !== null);
        return { items, totalItems };
    }

    // Only customer-scoped grants: a company-wide expiry is a catalog-wide policy change.
    // Those are already visible on /discounts.
    async findExpiringSoon(
        ctx: RequestContext,
        withinDays: number,
        allowedPriceTypeCodes: string[],
    ): Promise<{ items: DiscountGrant[]; totalItems: number }> {
        const now = new Date();
        const horizon = new Date(now.getTime() + withinDays * 24 * 60 * 60 * 1000);
        const qb = this.connection
            .getRepository(ctx, DiscountGrant)
            .createQueryBuilder('grant')
            .leftJoinAndSelect('grant.counterparties', 'counterparty')
            .where('grant.scopeType = :customer', { customer: 'customer' })
            .andWhere(
                'grant.validTo > :now AND grant.validTo <= :horizon AND grant.frozenAt IS NULL',
                {
                    now,
                    horizon,
                },
            )
            .andWhere(RULE_PRICE_TYPE_ALLOWED_SQL, {
                allowedPriceTypeCodes: allowedPriceTypeCodes.length ? allowedPriceTypeCodes : [''],
            })
            .orderBy('grant.validTo', 'ASC');
        return getPageAndCount(qb, EXPIRING_SOON_TOP_N);
    }
}
