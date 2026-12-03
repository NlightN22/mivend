import { fetchCounterpartyManagerOptions } from '../api/counterpartyManagers';
import { sharedFilterOptions } from './sharedFilterOptions';

export const useCustomerManagerFilterOptions = sharedFilterOptions(
    'customer managers',
    fetchCounterpartyManagerOptions,
);
