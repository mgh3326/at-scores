import { z } from "zod";

import { markets } from "./markets";
export type { Market } from "./markets";
export const runID = z.uuid();
export const market = z.enum(markets);
export const symbolName = z.string().min(1).max(64).regex(/^[^/\\\p{Cc}]+$/u)
  .refine((value) => value !== "." && value !== "..");
const text = z.string();
const nullable = text.nullable();
const optional = nullable.optional();
const observation = z.object({
  value: text, source: text, event_at: text, first_observed_at: text,
});
const factor = z.object({
  usage: z.enum(["used", "present_but_stale", "missing"]).nullable().optional(),
  usage_reason: z.enum(["not_recorded"]).nullable().optional(),
  observation: observation.nullable(), percentile: nullable, reason: nullable,
});
const row = z.object({
  name: nullable.optional(),
  name_reason: z.enum(["name_unknown"]).nullable().optional(),
  symbol: text,
  rank: z.number().int().nullable(),
  buy_strength: nullable,
  reduce_basis: nullable,
  funding_priority: nullable.optional(),
  short_strength: nullable.optional(),
  score: optional,
  data_readiness: nullable,
  data_readiness_unknown_reason: nullable,
  score_unavailable_reason: optional,
  reduce_basis_unknown_reason: optional,
  exclusion_reason: optional,
  pending_news: z.number().int().nullish(),
  holdings_oldest_observed_at: optional,
  holdings_snapshot_state: optional,
  holdings_snapshot_stale: z.boolean().nullish(),
  factors: z.record(text, factor),
});
// A null board does not apply to the run's market; buy and sell always carry rows.
const boards = z.object({
  buy: z.array(row),
  sell: z.array(row),
}).catchall(z.array(row).nullable());
const boardState = z.object({
  state: z.enum(["ranked", "held", "empty", "unavailable", "not_applicable"]),
  reason: nullable,
  ranked_buy_candidates: z.number().int().nullish(),
});
// Null or absent for runs stored before policy v4.
const boardStates = z.object({
  buy: boardState, sell: boardState, cash_raising: boardState,
  futures_close: boardState, futures_short: boardState,
});
const metadata = z.object({
  run_id: runID, market, venue: text, session: text, cutoff_at: text,
  stored_at: text, policy_version: text, price_basis_at: optional,
  price_basis: z.enum(["latest_price_factor_bar"]).nullable().optional(),
  price_basis_reason: z.enum(["not_recorded", "no_used_price_factors"]).nullable().optional(),
});
export const runPage = z.object({
  runs: z.array(metadata.extend({ board_counts: z.record(text, z.number().int().nullable()) })),
  next_offset: z.number().int().nullable(),
});
export const runDetail = metadata.extend({ boards, board_states: boardStates.nullish() });
const plan = z.object({
  state: z.enum(["active", "watch"]),
  quote_currency: text,
  buy_limit_price: optional,
  buy_max_price: optional,
  sell_target_price: optional,
  stop_price: optional,
  invalidation_price: optional,
  quantity: optional,
  notional: optional,
  budget: text,
  valid_until: optional,
  data_cutoff: text,
  mock_only: z.boolean(),
  reason_code: optional,
  reason_detail: optional,
});
export const symbolDetail = runDetail.extend({
  name: nullable.optional(),
  name_reason: z.enum(["name_unknown"]).nullable().optional(),
  symbol: text,
  level_plan: plan.nullable(),
  level_plan_reason: nullable,
});
export type Row = z.infer<typeof row>;
export type BoardState = z.infer<typeof boardState>;
export type Run = z.infer<typeof runDetail>;
export type RunSummary = z.infer<typeof metadata>;
export type SymbolDetail = z.infer<typeof symbolDetail>;
