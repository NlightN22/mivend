import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import {
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { randomUUID } from 'crypto';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';
import { NumberingService } from '@mivend/plugin-numbering';
import { withAggregateLock } from 'shared';

import { assertBenefit } from './discount-benefit';
import { GrantBenefitService } from './grant-benefit.service';
import { DiscountGrantRequest } from './discount-grant-request.entity';
import { SpecialTermsSignedPaperService } from './special-terms-signed-paper/special-terms-signed-paper.service';
import { draftEntryFields, draftValues, submittedInput } from './discount-grant-draft-fields';
import { DiscountGrantWorkRequestService } from './discount-grant-work-request.service';
import type { DiscountGrantRequestResult } from './discount-grant.types';
import type { DiscountGrantDraftInput } from './discount-grant.types';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { DiscountRegistryService } from './discount-registry.service';
import { DocumentTemplateService } from './document-template.service';
import { DocumentScopePort } from './document-scope.port';
import { assertNamedParties } from './grant-party-check';
import { GrantRequestPort } from './grant-request.port';
import { SpecialTermsCapService } from './special-terms-cap.service';
import { validateDraft } from './special-terms-validation';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOT_FOUND = 'The draft was not found';

interface Actor {
    erpId: string;
    administratorId: string;
    name: string;
}

// A request saved unsent: no outbox row and no approval until it is submitted, which runs the checks of a new filing.
@Injectable()
export class DiscountGrantDraftService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly numbering: NumberingService,
        private readonly registry: DiscountRegistryService,
        private readonly port: GrantRequestPort,
        private readonly work: DiscountGrantWorkRequestService,
        private readonly benefits: GrantBenefitService,
        private readonly templates: DocumentTemplateService,
        private readonly caps: SpecialTermsCapService,
        private readonly signedPaper: SpecialTermsSignedPaperService,
        private readonly scopes: DocumentScopePort = new DocumentScopePort(),
    ) {}

    async save(
        ctx: RequestContext,
        requested: DiscountGrantDraftInput,
        id?: ID | null,
        uuid?: string | null,
    ): Promise<DiscountGrantRequestResult> {
        const actor = await this.actor(ctx);
        const input = await this.templates.apply(ctx, 'special-terms', requested, 'draft');
        validateDraft(input);
        await this.caps.assertDraftWithinCaps(ctx, input);
        assertBenefit(input, () => ctx.channel.defaultCurrencyCode, false);
        await this.benefits.assertProducts(ctx, input.productIds);
        if (uuid && !UUID_V4.test(uuid)) throw new UserInputError('The uuid is not a v4 uuid');
        const key = id ? (await this.requestOfEntry(ctx, id)).uuid : (uuid ?? randomUUID());
        return withAggregateLock(this.connection, ctx, `discount-grant-draft:${key}`, async tx => {
            const repo = this.connection.getRepository(tx, DiscountGrantRequest);
            const found = await repo.findOne({ where: { uuid: key } });
            const row = found && (await this.lockRow(tx, Number(found.id)));
            if (row) {
                this.assertOwner(row, actor);
                if (row.status !== 'draft') {
                    throw new UserInputError('The request has been sent and is no longer a draft');
                }
            }
            const values = await draftValues(this.work, tx, {
                ...input,
                // The edit form does not carry which terms a renewal replaces.
                supersedesDiscountRuleId:
                    input.supersedesDiscountRuleId ?? row?.draft?.supersedesDiscountRuleId,
            });
            const request = await repo.save(
                Object.assign(
                    row ??
                        new DiscountGrantRequest({
                            uuid: key,
                            number: await this.numbering.next(tx, 'discount-grant'),
                            version: 1,
                            status: 'draft',
                            payload: null,
                            ruleErpId: `portal-${key}`,
                            initiatorErpId: actor.erpId,
                            initiatorAdministratorId: actor.administratorId,
                        }),
                    values.row,
                ),
            );
            // Copied once, when the renewal draft appears; from then on it is the draft's own.
            if (!row && input.supersedesDiscountRuleId) {
                await this.scopes.inherit(tx, input.supersedesDiscountRuleId, key);
            }
            const fields = draftEntryFields(request, input, values, actor);
            const entry = row
                ? await this.registry.updateFromRequest(tx, request.id, fields)
                : await this.registry.createFromRequest(tx, fields);
            return { id: String(entry.id), number: request.number, status: entry.status };
        });
    }

    // The uuid a scope is saved under: a draft only for its initiator, sent terms for whoever sees them.
    async scopeUuid(ctx: RequestContext, id: ID, allowedPriceTypeCodes: string[]): Promise<string> {
        const actor = await this.actor(ctx);
        const { requestId, uuid } = await this.requestOfEntry(ctx, id);
        const row = await this.connection
            .getRepository(ctx, DiscountGrantRequest)
            .findOneOrFail({ where: { id: requestId } });
        if (row.status === 'draft') {
            this.assertOwner(row, actor);
            return uuid;
        }
        const seen = await this.registry.findVisibleById(
            ctx,
            id,
            allowedPriceTypeCodes,
            actor.administratorId,
        );
        if (!seen) throw new UserInputError(NOT_FOUND);
        const ids = seen.counterpartyIds ?? [];
        await assertNamedParties(this.connection, this.accessScope, ctx, ids);
        return uuid;
    }

    // Idempotent under the request lock: the second submit finds the request already sent and returns it.
    async submit(
        ctx: RequestContext,
        id: ID,
        assertAllowed: (priceTypeCode: string, counterpartyIds: string[]) => Promise<void>,
    ): Promise<DiscountGrantRequestResult> {
        const actor = await this.actor(ctx);
        const { requestId, uuid } = await this.requestOfEntry(ctx, id);
        return withAggregateLock(this.connection, ctx, `discount-grant-draft:${uuid}`, async tx => {
            const row = await this.lockRow(tx, requestId);
            this.assertOwner(row, actor);
            const repo = this.connection.getRepository(tx, DiscountRegistryEntry);
            if (row.status !== 'draft') {
                const sent = await repo.findOneOrFail({
                    where: { grantRequestId: String(row.id) },
                });
                return { id: String(sent.id), number: row.number, status: sent.status };
            }
            const input = await this.templates.apply(
                tx,
                'special-terms',
                submittedInput(row.draft ?? {}),
                'submit',
                await this.scopes.exists(tx, { ownerType: 'special-terms', ownerUuid: uuid }),
            );
            // Access may have been taken away since the draft was saved.
            const ids = (input.counterpartyIds ?? []).map(String);
            if (input.priceTypeCode) await assertAllowed(input.priceTypeCode, ids);
            const rules = await this.work.filingRules(tx, input, ids, false);
            const prepared = await this.work.prepare(tx, input, ids, rules);
            if (input.commitmentLevel === 'customer-signed') {
                await this.signedPaper.assertCanFile(
                    tx,
                    uuid,
                    await this.accessScope.getActorIdentity(tx),
                );
            }
            await this.work.assertParties(tx, prepared.ids, input.partnerId, true);
            Object.assign(row, {
                status: 'submitted',
                payload: { ...prepared.payload, template: input.template },
                draft: null,
                title: input.title?.trim() || null,
                allowsBelowFloor: prepared.needsFloorApproval,
                floorRequired: prepared.needsFloorApproval ? 1 : 0,
                contractCommitmentId: prepared.commitment?.id ?? null,
                commitmentExceptionReason: input.commitmentExceptionReason?.trim() || null,
            });
            await this.connection.getRepository(tx, DiscountGrantRequest).save(row);
            const entry = await this.registry.updateFromRequest(tx, row.id, {
                ...draftEntryFields(
                    row,
                    {
                        ...input,
                        percent: prepared.payload.percent,
                        ladder: prepared.payload.ladder,
                    },
                    { commitment: prepared.commitment },
                    actor,
                ),
                status: 'pending',
                counterpartyIds: prepared.ids,
            });
            await this.port.enqueue(tx, Number(row.id));
            return { id: String(entry.id), number: row.number, status: entry.status };
        });
    }

    private async actor(ctx: RequestContext): Promise<Actor> {
        if (!ctx.userHasPermissions([CustomPermission.RequestDiscountGrantApproval.Permission])) {
            throw new ForbiddenError();
        }
        const erpId = await this.accessScope.getActorErpId(ctx);
        const administrator = await this.accessScope.getActorAdministrator(ctx);
        if (!erpId || !administrator) {
            throw new UserInputError(
                'Your account has no ERP id, so a discount grant cannot be sent for approval',
            );
        }
        return { erpId, administratorId: administrator.id, name: administrator.name };
    }

    private async requestOfEntry(
        ctx: RequestContext,
        entryId: ID,
    ): Promise<{ requestId: number; uuid: string }> {
        const entry = await this.connection
            .getRepository(ctx, DiscountRegistryEntry)
            .findOne({ where: { id: Number(entryId) } });
        const request = entry?.grantRequestId
            ? await this.connection
                  .getRepository(ctx, DiscountGrantRequest)
                  .findOne({ where: { id: Number(entry.grantRequestId) } })
            : null;
        if (!request) throw new UserInputError(NOT_FOUND);
        return { requestId: Number(request.id), uuid: request.uuid };
    }

    private lockRow(tx: RequestContext, requestId: number): Promise<DiscountGrantRequest> {
        return this.connection.getRepository(tx, DiscountGrantRequest).findOneOrFail({
            where: { id: requestId },
            lock: { mode: 'pessimistic_write' },
        });
    }

    // Another person's request answers like a missing one.
    private assertOwner(row: DiscountGrantRequest, actor: Actor): void {
        if (row.initiatorAdministratorId !== actor.administratorId) {
            throw new UserInputError(NOT_FOUND);
        }
    }
}
