import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';

import type { WorkTaskPage } from './work-tasks.mapping';
import { WorkTasksService } from './work-tasks.service';
import type { WorkTasksArgs } from './work-tasks.service';

@Resolver()
export class WorkTasksResolver {
    constructor(private readonly tasks: WorkTasksService) {}

    @Query()
    @Allow(Permission.Authenticated)
    myWorkTasks(@Ctx() ctx: RequestContext, @Args() args: WorkTasksArgs): Promise<WorkTaskPage> {
        return this.tasks.mine(ctx, args);
    }
}
