export { ExternalSliceSetRequest } from '../entities/external-slice-set-request.entity';
import { SliceSetFactsService } from './slice-set-facts.service';
import { SliceSetRequestService } from './slice-set-request.service';
import { SliceSetResultHandler } from './slice-set-result.handler';
import { SliceSetSenderService } from './slice-set-sender.service';

export const SLICE_SET_PROVIDERS = [
    SliceSetFactsService,
    SliceSetRequestService,
    SliceSetSenderService,
    SliceSetResultHandler,
];
