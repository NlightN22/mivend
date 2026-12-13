import { adminApi } from './client';
import {
    CreateMarketingActivityDocument,
    MarketingActivityDocument,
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
