import { adminApi } from './client';
import {
    MarketingActivityResultsDocument,
    type MarketingActivityResultsQuery,
} from './generated/graphql';

export type MarketingResultsAnswer = MarketingActivityResultsQuery['marketingActivityResults'];

export async function fetchMarketingResults(id: string): Promise<MarketingResultsAnswer> {
    return (await adminApi(MarketingActivityResultsDocument, { id })).marketingActivityResults;
}
