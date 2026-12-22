import { adminApi } from './client';
import {
    CreateMarketingActivityDocument,
    MarketingActivityDocument,
    PublishMarketingActivityDocument,
    SetMarketingActivityRebateProgramDocument,
    StopMarketingActivityDocument,
    type StopMarketingActivityMutation,
    type CreateMarketingActivityInput,
    type MarketingActivityFieldsFragment,
} from './generated/graphql';

export type MarketingActivityDetail = MarketingActivityFieldsFragment;

export async function fetchMarketingActivity(id: string): Promise<MarketingActivityDetail | null> {
    return (await adminApi(MarketingActivityDocument, { id })).marketingActivity;
}

export async function createMarketingActivity(
    input: CreateMarketingActivityInput,
): Promise<{ id: string }> {
    return (await adminApi(CreateMarketingActivityDocument, { input })).createMarketingActivity;
}

export async function publishMarketingActivity(id: string, published: boolean): Promise<boolean> {
    const { publishMarketingActivity: activity } = await adminApi(
        PublishMarketingActivityDocument,
        {
            id,
            published,
        },
    );
    return activity.publishedToClient;
}

export type StoppedMarketingActivity = StopMarketingActivityMutation['stopMarketingActivity'];

export async function stopMarketingActivity(
    id: string,
    reason: string,
): Promise<StoppedMarketingActivity> {
    return (await adminApi(StopMarketingActivityDocument, { id, reason })).stopMarketingActivity;
}

export async function setMarketingRebateProgram(
    id: string,
    programUuid: string | null,
): Promise<void> {
    await adminApi(SetMarketingActivityRebateProgramDocument, { id, programUuid });
}
