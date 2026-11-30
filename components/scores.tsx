import { markets, type Market, type Row, type Run, type RunSummary, type SymbolDetail } from "../lib/contract";
import { boardURL, symbolURL } from "../lib/navigation";

const marketLabels: Record<Market, string> = { kr: "국내", us: "미국", upbit: "업비트", binance: "바이낸스" };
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
};
const unknown = "미확인";
const requiredPrefix = "required_factor_missing:";
const priceFactors = new Set(["momentum", "distance_to_support", "rsi", "volatility", "turnover",
  "common_preferred_comovement", "traded_value_acceleration"]);
const nonPriceFactors = new Set(["flow", "investor_flow", "consensus_revision", "disclosure_direction",
  "news", "news_direction", "earnings_distance"]);
const kst = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function label(value: string): string {
  if (value.startsWith(requiredPrefix)) return `필수 요인 누락 · ${label(value.slice(requiredPrefix.length))}`;
  return Object.hasOwn(labels, value) ? labels[value] : value.replaceAll("_", " ");
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : `${kst.format(date)} KST`;
}

function Time({ value }: { value?: string | null }) {
  return value ? <time dateTime={value}>{dateLabel(value)}</time> : <span className="flag unknown">{unknown}</span>;
}

function scoreReason(row: Row) {
  return row.score_unavailable_reason ?? row.reduce_basis_unknown_reason ?? "";
}

function Quality({ row }: { row: Row }) {
  const reasons = Object.values(row.factors).map(({ reason }) => reason);
  const stale = row.holdings_snapshot_stale || reasons.includes("stale");
  const reason = scoreReason(row);
  const missingRequired = reason.startsWith(requiredPrefix);
  const thin = ["below_minimum_readiness", "no_comparable_factors"].includes(reason) ||
    reasons.includes("insufficient_coverage");
  return <>
    {stale && <span className="flag stale">오래됨</span>}
    {missingRequired && <span className="flag required">필수 요인 누락</span>}
    {thin && <span className="flag thin">근거 부족</span>}
  </>;
}

function Metric({ value }: { value?: string | number | null }) {
  return value ?? <span className="flag unknown">{unknown}</span>;
}

function score(row: Row, board: string) {
  return board === "buy" ? row.buy_strength : board === "sell" ? row.reduce_basis :
    row.score ?? row.buy_strength ?? row.reduce_basis;
}

function readiness(row: Row) {
  return row.data_readiness === null ? null : `${(Number(row.data_readiness) * 100).toFixed(0)}%`;
}

function NoData({ reason }: { reason: string }) {
  return <div className="empty"><strong>데이터 없음</strong><p>{reason}</p></div>;
}

function Candidate({ row, run, board }: { row: Row; run: Run; board: string }) {
  const reason = row.exclusion_reason || scoreReason(row);
  const evidence = Object.entries(row.factors)
    .find(([, factor]) => factor.observation !== null && factor.percentile !== null)?.[0];
  return <li><a className="candidate" href={symbolURL(run.market, run.run_id, row.symbol, board)}>
    <span className="candidate-rank" aria-label={`순위 ${row.rank ?? unknown}`}><Metric value={row.rank} /></span>
    <span className="candidate-symbol"><strong>{row.symbol}</strong><span aria-hidden="true">›</span></span>
    <span className="candidate-score"><span className="sr-only">점수 </span><Metric value={score(row, board)} /></span>
    <span className="candidate-readiness"><span className="sr-only">준비율 </span><Metric value={readiness(row)} /></span>
    {reason ? <small className="candidate-reason">{label(reason.startsWith(requiredPrefix) ? reason.slice(requiredPrefix.length) : reason)}</small>
      : evidence && <small className="candidate-reason">근거 · {label(evidence)}</small>}
    <span className="candidate-flags"><Quality row={row} /></span>
  </a></li>;
}

function isExcluded(row: Row) {
  const reason = scoreReason(row);
  return Boolean(row.exclusion_reason) || reason.startsWith(requiredPrefix) ||
    (row.rank === null && !!reason && reason !== "not_recorded" && reason !== "readiness_unknown");
}

function RunContext({ run }: { run: Run }) {
  return <dl className="run-context">
    <div><dt>컷오프</dt><dd><Time value={run.cutoff_at} /></dd></div>
    <div><dt>가격 기준일</dt><dd><Metric /></dd></div>
    <div><dt>거래소</dt><dd>{run.venue} · {label(run.session)}</dd></div>
    <div><dt>정책</dt><dd>{run.policy_version}</dd></div>
  </dl>;
}

export function ScoreBoard({ market, selected, runs, run, board }: {
  market: Market;
  selected?: string;
  runs: RunSummary[];
  run?: Run;
  board: string;
}) {
  const rows = run?.boards[board] ?? [];
  const ranked = rows.filter((row) => !isExcluded(row));
  const excluded = rows.filter(isExcluded);
  return <>
    <h1>후보 점수표</h1>
    <p className="muted">어떤 종목부터 살펴볼지 정하는 화면</p>
    <nav className="switch markets" aria-label="시장">
      {markets.map((name) => <a key={name} href={boardURL(name)} aria-current={name === market ? "page" : undefined}>
        {marketLabels[name]}
      </a>)}
    </nav>
    <form className="run-picker" action="/" method="get">
      <input type="hidden" name="market" value={market} />
      <input type="hidden" name="board" value={board} />
      <label className="sr-only" htmlFor="run">회차</label>
      <select id="run" name="run" defaultValue={selected ?? ""}>
        <option value="">{runs[0] ? `최신 · ${dateLabel(runs[0].cutoff_at)}` : "최신"}</option>
        {runs.map((item) => <option key={item.run_id} value={item.run_id}>{dateLabel(item.cutoff_at)} · {label(item.session)}</option>)}
      </select>
      <button>회차 선택</button>
    </form>
    {run ? <>
      <RunContext run={run} />
      <nav className="switch boards" aria-label="후보 보드">
        {Object.keys(run.boards).map((name) => <a key={name} className={name === "sell" ? "sell-switch" : undefined}
          href={boardURL(market, selected, name)} aria-current={name === board ? "page" : undefined}>
          {label(name)}
        </a>)}
      </nav>
      <section className="board-section" aria-label={label(board)}>
        {ranked.length > 0 && <div className="panel candidate-panel">
          <div className="candidate-head" aria-hidden="true"><span>순위</span><span>종목</span><span>점수</span><span>준비율</span></div>
          <ul>{ranked.map((row) => <Candidate key={row.symbol} run={run} board={board} row={row} />)}</ul>
        </div>}
        {excluded.length > 0 && <>
          <h2>순위 제외</h2>
          <div className="panel candidate-panel">
            <ul>{excluded.map((row) => <Candidate key={row.symbol} run={run} board={board} row={row} />)}</ul>
          </div>
        </>}
        {!rows.length && <NoData reason="선택한 회차에 이 보드의 후보 데이터가 저장되지 않았습니다." />}
      </section>
      <div className="legend" aria-label="상태 범례">
        <span className="flag buy">매수</span><span className="flag sell">매도</span>
        <span className="flag stale">오래됨</span><span className="flag thin">근거 부족</span>
        <span className="flag required">필수 요인 누락</span><span className="flag unknown">{unknown}</span>
      </div>
      <p className="muted">준비율은 점수에 쓸 수 있었던 입력의 비율입니다.</p>
    </> : <NoData reason="선택한 시장에 저장된 점수 회차가 없습니다." />}
  </>;
}

export function SymbolScore({ detail, board, row }: { detail: SymbolDetail; board: string; row: Row }) {
  const plan = detail.level_plan;
  const required = scoreReason(row).startsWith(requiredPrefix) ? scoreReason(row).slice(requiredPrefix.length) : null;
  const planReason = detail.level_plan_reason;
  return <>
    <a className="back" href={boardURL(detail.market, detail.run_id, board)}>‹ 점수표</a>
    <h1>{detail.symbol}</h1>
    <p className="muted">{marketLabels[detail.market]} · {detail.venue} · {label(board)} · <Time value={detail.cutoff_at} /></p>
    <section className="panel summary" aria-label="후보 요약">
      <div>
        <span className={`flag ${board === "sell" ? "sell" : "buy"}`}>{label(board)} · 순위 <Metric value={row.rank} /></span>
        <p className="muted">준비율 <Metric value={readiness(row)} /></p>
        <Quality row={row} />
      </div>
      <div className="summary-score"><small>{board === "sell" ? "감축 근거" : "점수"}</small><Metric value={score(row, board)} /></div>
      {(row.exclusion_reason || scoreReason(row)) && <p className="summary-reason">{label(row.exclusion_reason || scoreReason(row))}</p>}
      {board === "sell" && <dl className="holdings">
        <div><dt>보유 스냅샷</dt><dd><Time value={row.holdings_oldest_observed_at} /></dd></div>
        {row.holdings_snapshot_state && <div><dt>스냅샷 상태</dt><dd>{label(row.holdings_snapshot_state)}</dd></div>}
      </dl>}
    </section>
    <section>
      <h2>왜 이 점수인가</h2>
      {Object.entries(row.factors).length ? <ul className="panel factors">
        {Object.entries(row.factors).map(([name, factor]) => <li key={name}>
          <div className="factor-top"><div>
            <h3>{label(name)}</h3>
            {priceFactors.has(name) ? <small>가격 요인</small> : nonPriceFactors.has(name) ? <small>비가격 요인</small> : null}
          </div><strong><Metric value={factor.observation?.value} /></strong></div>
          <dl className="factor-meta">
            <div><dt>백분위</dt><dd><Metric value={factor.percentile} /></dd></div>
            {factor.observation && <>
              <div><dt>자료 시각</dt><dd><Time value={factor.observation.event_at} /></dd></div>
              <div><dt>최초 수신</dt><dd><Time value={factor.observation.first_observed_at} /></dd></div>
              <div><dt>출처</dt><dd>{factor.observation.source}</dd></div>
            </>}
          </dl>
          {factor.reason && <p className="muted">{label(factor.reason)}</p>}
          {name === required && <span className="flag required">필수 요인 누락</span>}
          {factor.reason === "stale" && <span className="flag stale">오래된 데이터</span>}
          {factor.reason === "insufficient_coverage" && <span className="flag thin">근거 부족</span>}
        </li>)}
      </ul> : <NoData reason="선택한 후보에 저장된 요인이 없습니다." />}
      <p className="muted readiness-note">준비율은 사용 가능한 요인 수를 적용 대상 요인과 확인 대기 뉴스의 합으로 나눈 값입니다. 확인 대기 뉴스 <Metric value={row.pending_news} />{row.pending_news != null && "건"}</p>
    </section>
    <section>
      <h2>가격 계획</h2>
      {plan ? <div className="panel plan">
        <dl>
          <div><dt>매수 구간</dt><dd>{[plan.buy_limit_price, plan.buy_max_price].filter((price) => price != null).join("–") || <Metric />}</dd></div>
          <div><dt>매도 목표</dt><dd><Metric value={plan.sell_target_price} /></dd></div>
          <div><dt>손절 기준</dt><dd><Metric value={plan.stop_price} /></dd></div>
          <div><dt>만기</dt><dd><Time value={plan.valid_until} /></dd></div>
          {plan.invalidation_price && <div><dt>무효화 가격</dt><dd>{plan.invalidation_price}</dd></div>}
        </dl>
        <p className="muted">{label(plan.state)} · {plan.quote_currency}{plan.mock_only && " · 모의 전용"}{plan.reason_code && ` · ${label(plan.reason_code)}`}</p>
        {plan.reason_detail && <p className="muted">{plan.reason_detail}</p>}
      </div> : <div className="empty"><strong>저장된 가격 계획 없음</strong>
        {planReason === "source_unavailable" && <p>가격 계획 출처를 확인할 수 없습니다.</p>}
        {planReason === "plan_product_unsupported" && <p>이 시장의 가격 계획은 지원되지 않습니다.</p>}
      </div>}
    </section>
  </>;
}
