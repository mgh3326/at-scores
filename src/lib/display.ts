import type { Market, Row } from "./contract";

export const marketLabels: Record<Market, string> = { kr: "국내", us: "미국", upbit: "업비트", binance: "바이낸스" };
const labels: Record<string, string> = {
  buy: "매수 후보", sell: "매도 검토", regular: "정규장", pre_regular: "정규장 전",
  post_regular: "정규장 후", continuous: "상시 거래", closed: "장 종료",
  momentum: "모멘텀", flow: "수급", investor_flow: "투자자 수급", news: "뉴스",
  distance_to_support: "지지선 거리", rsi: "RSI", volatility: "변동성", turnover: "거래대금",
  consensus_revision: "컨센서스 변화", disclosure_direction: "공시 방향",
  news_direction: "뉴스 방향", earnings_distance: "실적 발표까지 남은 기간",
  not_recorded: "기록 없음", market_risk: "시장 위험", missing: "데이터 누락",
  missing_data: "데이터 누락", insufficient_coverage: "비교 표본 부족",
  below_minimum_readiness: "최소 준비율 미달", no_comparable_factors: "비교 가능한 요인 없음",
  readiness_unknown: "준비율 미확인", excluded: "순위 제외", stale: "오래된 데이터",
  missing_bars: "가격 봉 누락", active: "유효", watch: "관찰",
  snapshot_unavailable: "스냅샷을 불러올 수 없음",
  no_positions: "보유 없음",
  position_snapshot_unavailable: "포지션 스냅숏 미수신",
  used: "사용됨",
  present_but_stale: "오래된 값 있음",
  name_unknown: "종목명 미확인",
};
export const unknown = "미확인";
export const requiredPrefix = "required_factor_missing:";
export const priceFactors = new Set(["momentum", "distance_to_support", "rsi", "volatility", "turnover",
  "common_preferred_comovement", "traded_value_acceleration"]);
export const nonPriceFactors = new Set(["flow", "investor_flow", "consensus_revision", "disclosure_direction",
  "news", "news_direction", "earnings_distance"]);
const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function label(value: string): string {
  if (value.startsWith(requiredPrefix)) return `필수 요인 누락 · ${label(value.slice(requiredPrefix.length))}`;
  return Object.hasOwn(labels, value) ? labels[value] : value.replaceAll("_", " ");
}

export function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : `${kst.format(date)} KST`;
}

export function ageLabel(value: string, now = Date.now()) {
  const cutoff = new Date(value).valueOf();
  if (!Number.isFinite(cutoff)) return "나이 미확인";
  const minutes = Math.max(0, Math.floor((now - cutoff) / 60_000));
  if (minutes < 1) return "1분 미만 전";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
}

export function scoreReason(row: Row) {
  return row.score_unavailable_reason ?? row.reduce_basis_unknown_reason ?? "";
}

export function score(row: Row, board: string) {
  const boardScore = board === "buy" ? row.buy_strength : board === "sell" ? row.reduce_basis :
    board === "cash_raising" ? row.funding_priority : board === "futures_short" ? row.short_strength : null;
  return boardScore ?? row.score ?? row.buy_strength ?? row.reduce_basis;
}

export function readiness(row: Row) {
  return row.data_readiness === null ? null : `${(Number(row.data_readiness) * 100).toFixed(0)}%`;
}

export function isExcluded(row: Row) {
  const reason = scoreReason(row);
  return Boolean(row.exclusion_reason) || reason.startsWith(requiredPrefix) ||
    (row.rank === null && !!reason && reason !== "not_recorded" && reason !== "readiness_unknown");
}


export type Sort = 'rank' | 'score' | 'readiness';

export function numeric(value: string | number | null | undefined) {
  if (value == null) return null;
  const [numerator, denominator = '1'] = String(value).split('/');
  const result = Number(numerator) / Number(denominator);
  return Number.isFinite(result) ? result : null;
}

export function compareCandidates(a: Row, b: Row, board: string, sort: Sort) {
  const value = (row: Row) => sort === 'rank' ? row.rank :
    numeric(sort === 'score' ? score(row, board) : row.data_readiness);
  const left = value(a);
  const right = value(b);
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return sort === 'rank' ? left - right : right - left;
}
