import gql from 'graphql-tag';
import { PluginCommonModule, VendurePlugin, type RuntimeVendureConfig } from '@vendure/core';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { CounterpartyPlugin } from '@mivend/plugin-counterparty';
import { NotificationPlugin, registerNotificationTypes } from '@mivend/plugin-notification';

import { COMMITMENT_NOTIFICATION_TYPES } from './commitment-notices';
import { CommitmentBrandSummaryService } from './commitment-brand-summary.service';
import { CommitmentDecisionResolver } from './commitment-decision.resolver';
import { CommitmentDecisionService } from './commitment-decision.service';
import { CommitmentFactStore } from './commitment-fact.store';
import { CommitmentFiguresService } from './commitment-figures.service';
import { CommitmentFulfilmentResolver } from './commitment-fulfilment.resolver';
import { commitmentFulfilmentSchema } from './commitment-fulfilment.schema';
import { CommitmentRecipientsService } from './commitment-recipients.service';
import { CommitmentShortfallSummaryService } from './commitment-shortfall-summary.service';
import { CommitmentShortfallService } from './commitment-shortfall.service';
import {
    createCommitmentShortfallTask,
    type CommitmentTrackingOptions,
} from './commitment-shortfall.scheduled-task';
import { ContractCommitmentCutoff } from './contract-commitment-cutoff.entity';
import { ContractCommitmentFact } from './contract-commitment-fact.entity';

@VendurePlugin({
    imports: [PluginCommonModule, AccessControlPlugin, CounterpartyPlugin, NotificationPlugin],
    entities: [ContractCommitmentFact, ContractCommitmentCutoff],
    providers: [
        registerNotificationTypes(Object.values(COMMITMENT_NOTIFICATION_TYPES)),
        CommitmentBrandSummaryService,
        CommitmentDecisionService,
        CommitmentFactStore,
        CommitmentFiguresService,
        CommitmentRecipientsService,
        CommitmentShortfallService,
        CommitmentShortfallSummaryService,
    ],
    exports: [CommitmentShortfallSummaryService],
    adminApiExtensions: {
        schema: gql`
            ${commitmentFulfilmentSchema}
        `,
        resolvers: [CommitmentFulfilmentResolver, CommitmentDecisionResolver],
    },
    configuration: (config: RuntimeVendureConfig) => {
        const options = CommitmentTrackingPlugin.options;
        config.schedulerOptions.tasks = [
            ...(config.schedulerOptions.tasks ?? []),
            createCommitmentShortfallTask(options),
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class CommitmentTrackingPlugin {
    static options: CommitmentTrackingOptions = { instanceType: 'branch' };

    static init(options: CommitmentTrackingOptions): typeof CommitmentTrackingPlugin {
        this.options = options;
        return CommitmentTrackingPlugin;
    }
}
