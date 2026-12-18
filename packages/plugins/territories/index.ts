export { TerritoriesPlugin } from './src/territories.plugin';
export { Territory } from './src/entities/territory.entity';
export { SalesChannel } from './src/entities/sales-channel.entity';
export { TerritoryControl } from './src/entities/territory-control.entity';
export { TerritoryMember } from './src/entities/territory-member.entity';
export { TerritoryAssignee } from './src/entities/territory-assignee.entity';
export * from './src/types';
export { TerritoryReadService } from './src/territory-read.service';
export { TerritoryCompositionService } from './src/territory-composition.service';
export { TerritoryTransferRequest } from './src/entities/territory-transfer-request.entity';
export { TerritoryTransferApplyService } from './src/territory-transfer-apply.service';
export type {
    TransferDecision,
    TransferDecisionResult,
} from './src/territory-transfer-apply.service';
export { TransferRequestPort } from './src/transfer-request.port';
export { ProductRangeService } from './src/product/product-range.service';
export { ProductSliceService } from './src/product/product-slice.service';
export { ProductTransferApplyService } from './src/product/product-transfer-apply.service';
export { ProductTransferPlanService } from './src/product/product-transfer-plan.service';
export { ProductTransferSqlService } from './src/product/product-transfer-sql.service';
export { ProductRuleRowsService } from './src/product/product-rule-rows.service';
export { todayIso } from './src/date-rules';
export { EffectiveDateService } from './src/effective-date.service';
export { channelLockKey } from './src/member-limits';
export * from './src/transfer-types';
export { TerritoryUnassignedFeedService } from './src/territory-unassigned-feed.service';
export { RangeGainFeedService } from './src/product/range-gain-feed.service';
export type { RangeGainFeedItem } from './src/product/range-gain-feed.service';
export type {
    UnassignedFeedItem,
    UnassignedRecipient,
} from './src/territory-unassigned-feed.service';
export { TerritoryProductRule } from './src/entities/territory-product-rule.entity';
export { TerritoryProductRange } from './src/entities/territory-product-range.entity';
export { TerritoryProductControlRule } from './src/entities/territory-product-control-rule.entity';
export { TerritoryProductControlRange } from './src/entities/territory-product-control-range.entity';
export { TerritoryCounterpartyProduct } from './src/entities/territory-counterparty-product.entity';
export { TerritoryProductViolation } from './src/entities/territory-product-violation.entity';
export { TerritoryRangeChange } from './src/entities/territory-range-change.entity';
export {
    TerritoryRangeChangeService,
    TooManyRangeChangesError,
    TOO_MANY_RANGE_CHANGES,
} from './src/product/territory-range-change.service';
export type { RangeChangeSummary, MovedPair } from './src/product/territory-range-change.service';
export { TerritoryScopeService } from './src/territory-scope.service';
export { visibilityClause } from './src/scope-rules';
export { TerritoryProductControlRefresh } from './src/entities/territory-product-control-refresh.entity';
export { TerritoryProductSize } from './src/entities/territory-product-size.entity';
export { derivedMembershipSql } from 'shared';
export { PartnerTerritoryMember } from './src/entities/partner-territory-member.entity';
export { PartnerTerritoryBackfillLog } from './src/entities/partner-territory-backfill-log.entity';
export { PartnerTerritoryMemberService } from './src/partner-territory/partner-territory-member.service';
export { ProductScope } from './src/entities/product-scope.entity';
export { ProductScopeVersion } from './src/entities/product-scope-version.entity';
export { ProductScopeService } from './src/product-scope/product-scope.service';
export { ProductScopeReadService } from './src/product-scope/product-scope-read.service';
export { ScopePinService } from './src/product-scope/scope-pin.service';
export type { ResolvedProductScope } from './src/product-scope/product-scope-types';
