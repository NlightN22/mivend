import type { DocumentNode } from 'graphql';
import { gql } from 'graphql-tag';

import { cancellationSdl } from './cancellation.schema';
import { allocationSdl } from './allocation.schema';
import { changesSdl } from './changes.schema';
import { cycleWindowsSdl } from './cycle-windows.schema';
import { countSplitSdl } from './count-split.schema';
import { coverageSdl } from './coverage.schema';
import { companyGapSdl } from './company-gap.schema';
import { companyAssignmentSdl } from './company-assignment.schema';
import { managerPerformanceSdl } from './manager-performance.schema';
import { planFactDailySdl } from './plan-fact-daily.schema';
import { partnerTotalSdl } from './partner-total.schema';
import { frozenSdl } from './frozen.schema';
import { kpisSdl } from './kpis.schema';
import { linesSdl } from './lines.schema';
import { operationsSdl } from './operations.schema';
import { partsSdl } from './parts.schema';
import { planSdl } from './plan.schema';
import { planningModelSdl } from './planning-model.schema';
import { rangeChangesSdl } from './range-changes.schema';
import { sliceRulesSdl } from './slice-rules.schema';

export const adminApiExtensions: DocumentNode = gql`
    ${planSdl}
    ${planningModelSdl}
    ${linesSdl}
    ${allocationSdl}
    ${kpisSdl}
    ${sliceRulesSdl}
    ${partsSdl}
    ${rangeChangesSdl}
    ${operationsSdl}
    ${changesSdl}
    ${cancellationSdl}
    ${frozenSdl}
    ${coverageSdl}
    ${partnerTotalSdl}
    ${companyGapSdl}
    ${companyAssignmentSdl}
    ${managerPerformanceSdl}
    ${planFactDailySdl}
    ${countSplitSdl}
    ${cycleWindowsSdl}
`;
