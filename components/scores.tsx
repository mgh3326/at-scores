import { markets, type Market, type Row, type Run, type RunSummary, type SymbolDetail } from "../lib/contract";
import { boardURL, symbolURL } from "../lib/navigation";

function sourceLabel(value: string) {
  return value.replaceAll("_", " ");
}

function Quality({ row }: { row: Row }) {
  const stale = row.holdings_snapshot_stale || Object.values(row.factors).some(({ reason }) => reason === "stale");
  const reason = row.score_unavailable_reason ?? row.reduce_basis_unknown_reason ?? "";
  const thin = row.data_readiness === null ||
    ["below_minimum_readiness", "no_comparable_factors", "readiness_unknown"].includes(reason) ||
    reason.startsWith("required_factor_missing:") ||
    Object.values(row.factors).some(({ reason }) => reason === "insufficient_coverage");
  return <>
    {stale && <span className="status stale">Stale data</span>}
    {thin && <span className="status thin">Thin evidence</span>}
  </>;
}

function Score({ row, board }: { row: Row; board: string }) {
  const reason = row.score_unavailable_reason ?? row.reduce_basis_unknown_reason;
  const score = (board === "buy" ? row.buy_strength : board === "sell" ? row.reduce_basis :
    row.score ?? row.buy_strength ?? row.reduce_basis);
  return <>{score ?? "Unknown"}{!score && reason && <small>{sourceLabel(reason)}</small>}</>;
}

function Readiness({ row }: { row: Row }) {
  return row.data_readiness === null
    ? <>Unknown{row.data_readiness_unknown_reason && <small>{sourceLabel(row.data_readiness_unknown_reason)}</small>}</>
    : <>{(Number(row.data_readiness) * 100).toFixed(1)}%</>;
}

export function ScoreBoard({ market, selected, runs, run }: {
  market: Market;
  selected?: string;
  runs: RunSummary[];
  run?: Run;
}) {
  return <>
    <h1>Score board</h1>
    <nav className="markets" aria-label="Market">
      {markets.map((name) => <a key={name} href={boardURL(name)} aria-current={name === market ? "page" : undefined}>
        {name}
      </a>)}
    </nav>
    <form action="/" method="get">
      <input type="hidden" name="market" value={market} />
      <label htmlFor="run">Run</label>
      <select id="run" name="run" defaultValue={selected ?? ""}>
        <option value="">Latest</option>
        {runs.map((item) => <option key={item.run_id} value={item.run_id}>{item.cutoff_at} · {sourceLabel(item.session)}</option>)}
      </select>
      <button>View run</button>
    </form>
    {run ? <section>
      <p className="muted">{run.venue} · {sourceLabel(run.session)} · <time>{run.cutoff_at}</time></p>
      <div className="panels">
        {Object.entries(run.boards).map(([name, rows]) => <section className="panel" key={name}>
          <h2 className="board">{sourceLabel(name)}</h2>
          {rows.length ? <div className="scroll" tabIndex={0} role="region" aria-label={`${name} candidates`}>
            <table>
              <thead><tr>{["Rank", "Symbol", "Score", "Readiness", "Exclusion"].map((label) =>
                <th scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody>
                {rows.map((row) => <tr key={row.symbol}>
                  <td>{row.rank ?? "Unknown"}</td>
                  <td><a href={symbolURL(market, run.run_id, row.symbol, name)}>{row.symbol}</a><Quality row={row} /></td>
                  <td><Score row={row} board={name} /></td>
                  <td><Readiness row={row} /></td>
                  <td>{row.exclusion_reason ? sourceLabel(row.exclusion_reason) : "—"}</td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p className="muted">No data</p>}
        </section>)}
      </div>
    </section> : <p className="muted">No data for this market</p>}
  </>;
}

export function SymbolScore({ detail, board, row }: { detail: SymbolDetail; board: string; row: Row }) {
  const plan = detail.level_plan;
  return <>
    <a href={boardURL(detail.market, detail.run_id)}>← Score board</a>
    <h1>{detail.symbol}</h1>
    <p className="muted">{detail.venue} · {sourceLabel(board)} · <time>{detail.cutoff_at}</time></p>
    <dl className="metrics">
      <div><dt>Rank</dt><dd>{row.rank ?? "Unknown"}</dd></div>
      <div><dt>Score</dt><dd><Score row={row} board={board} /></dd></div>
      <div><dt>Readiness</dt><dd><Readiness row={row} /></dd></div>
      {row.exclusion_reason && <div><dt>Exclusion</dt><dd>{sourceLabel(row.exclusion_reason)}</dd></div>}
    </dl>
    <Quality row={row} />
    <section>
      <h2>Factors</h2>
      <div className="panels">
        {Object.entries(row.factors).map(([name, factor]) => <section className="panel" key={name}>
          <h3>{sourceLabel(name)}</h3>
          <dl>
            <dt>Value</dt><dd>{factor.observation?.value ?? "Unknown"}</dd>
            <dt>Percentile</dt><dd>{factor.percentile ?? "Unknown"}</dd>
            {factor.observation && <>
              <dt>Data time</dt><dd><time>{factor.observation.event_at}</time></dd>
              <dt>First observed</dt><dd><time>{factor.observation.first_observed_at}</time></dd>
              <dt>Source</dt><dd>{factor.observation.source}</dd>
            </>}
            {factor.reason && <><dt>Reason</dt><dd>{sourceLabel(factor.reason)}</dd></>}
          </dl>
        </section>)}
      </div>
      {Object.keys(row.factors).length === 0 && <p className="muted">No data</p>}
    </section>
    <section className="panel">
      <h2>Level plan</h2>
      {plan ? <>
        <p>{plan.state} · {plan.quote_currency}{plan.mock_only && " · Mock only"}</p>
        <dl>
          {[
            ["Buy limit", plan.buy_limit_price], ["Buy maximum", plan.buy_max_price],
            ["Sell target", plan.sell_target_price], ["Stop", plan.stop_price],
            ["Invalidation", plan.invalidation_price], ["Quantity", plan.quantity], ["Notional", plan.notional],
            ["Budget", plan.budget], ["Valid until", plan.valid_until], ["Data cutoff", plan.data_cutoff],
            ["Reason", plan.reason_code && sourceLabel(plan.reason_code)], ["Detail", plan.reason_detail],
          ].map(([label, value]) => value == null ? null : <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </> : <p className="muted">{detail.level_plan_reason === "source_unavailable" ? "Source unavailable" : "No plan at cutoff"}</p>}
    </section>
  </>;
}
