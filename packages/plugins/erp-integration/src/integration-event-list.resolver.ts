import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, UserInputError } from '@vendure/core';
import { clampSuggestLimit, suggestFromValues } from 'shared';
import { CustomPermission } from '@mivend/plugin-access-control';

import { IntegrationEventListService } from './integration-event-list.service';
import type { IntegrationEventList, OutboxProblemRow } from './integration-event-list.service';
import type { IntegrationInboxEvent } from './entities/integration-inbox-event.entity';
import { InvalidListOptionsError } from './list-options';
import { OUTBOUND_EVENT_TYPES } from './outbound-event-types';
import { ALL_INBOUND_STREAMS } from './types';
import type { ListOptionsInput } from './list-options';

async function guarded<T>(work: Promise<T>): Promise<T> {
    try {
        return await work;
    } catch (error) {
        if (error instanceof InvalidListOptionsError) throw new UserInputError(error.message);
        throw error;
    }
}

@Resolver()
export class IntegrationEventListResolver {
    constructor(private readonly lists: IntegrationEventListService) {}

    @Query()
    @Allow(
        CustomPermission.ManageErpIntegration.Permission,
        CustomPermission.ReadExchangeHealth.Permission,
    )
    integrationInboxIssues(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: ListOptionsInput },
    ): Promise<IntegrationEventList<IntegrationInboxEvent>> {
        return guarded(this.lists.listInboxIssues(ctx, args.options));
    }

    @Query()
    @Allow(
        CustomPermission.ManageErpIntegration.Permission,
        CustomPermission.ReadExchangeHealth.Permission,
    )
    integrationOutboxProblems(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: ListOptionsInput },
    ): Promise<IntegrationEventList<OutboxProblemRow>> {
        return guarded(this.lists.listOutboxProblems(ctx, args.options));
    }

    @Query()
    @Allow(
        CustomPermission.ManageErpIntegration.Permission,
        CustomPermission.ReadExchangeHealth.Permission,
    )
    integrationEventFilterSuggestions(
        @Args() args: { list: string; prefix: string; limit?: number },
    ): string[] {
        if (args.list !== 'inbox' && args.list !== 'outbox') {
            throw new UserInputError('list must be inbox or outbox');
        }
        if (args.prefix.length > 64) throw new UserInputError('Invalid suggestion prefix');
        const values =
            args.list === 'inbox' ? ALL_INBOUND_STREAMS : Object.keys(OUTBOUND_EVENT_TYPES);
        return suggestFromValues(values, args.prefix, clampSuggestLimit(args.limit));
    }
}
