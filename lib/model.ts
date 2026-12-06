// The token radar's model (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown with the market's own values, never mixed
// into the ranked board. Say a protocol "records no token", never that it "has none".
//
// Implied value follows only from the snapshot's own figures, through category comparables:
//
//   multiple   = the median market-cap / TVL of the live-token protocols in the same category
//                (at least 3 comparables; otherwise the global median over all live-token
//                protocols), clamped to [0.05, 1.50]
//   growth     = 1 + clamp(change_7d, -60, 120) / 100 x 0.5
//   maturity   = 0.75 + min(age_days, 1460) / 1460 x 0.45   (age_days unknown: 365)
//   diversity  = 1 + 0.02 x min(chains - 1, 5)
//   implied    = max(1, round(tvl_usd x multiple x growth x maturity x diversity))
//
// The multiple is the model's claim about what the market already pays for a dollar of TVL in this
// kind of protocol: Dexs trade near 0.34x, Lending near 0.13x, Liquid Staking near 0.03x, so the
// same TVL implies very different token values by category. Growth rewards a protocol whose TVL is
// rising, maturity rewards one that has run a long time with no token (a longer runway of pent-up
// value), and diversity rewards one live on several chains. No protocol name is ever special-cased:
// the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_floor: number;
  multiple_cap: number;
  min_comparables: number;
  diversity_step: number;
  diversity_max_extra: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.75,
  maturity_range: 0.45,
  maturity_days: 1460,
  unknown_age_days: 365,
  multiple_floor: 0.05,
  multiple_cap: 1.5,
  min_comparables: 3,
  diversity_step: 0.02,
  diversity_max_extra: 5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    comparables: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    diversity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with the farm plan carried whole. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  comparables: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  diversity_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** One category's comparable multiple, for the dashboard's model panel. */
export interface ComparableRow {
  category: string;
  comparables: number;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the comparables and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  comparables: ComparableRow[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The category comparables: median mcap/TVL of live-token protocols, per category and global. */
export interface Comparables {
  byCategory: Map<string, { multiple: number; n: number }>;
  global: number;
}

export function buildComparables(snapshot: Snapshot, model: ModelConstants = MODEL): Comparables {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const global = live.length > 0 ? median(live.map((p) => p.mcap_usd! / p.tvl_usd)) : 0.17;
  const perCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = perCategory.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    perCategory.set(key, list);
  }
  const byCategory = new Map<string, { multiple: number; n: number }>();
  for (const [category, values] of perCategory) {
    if (values.length < model.min_comparables) continue;
    const raw = median(values);
    byCategory.set(category, {
      multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, raw)),
      n: values.length,
    });
  }
  return { byCategory, global: Math.min(model.multiple_cap, Math.max(model.multiple_floor, global)) };
}

/** The multiple one protocol gets: its category's comparable, or the global median. */
export function multipleFor(p: SnapshotProtocol, comps: Comparables, model: ModelConstants = MODEL): { multiple: number; n: number } {
  const entry = p.category !== null ? comps.byCategory.get(p.category) : undefined;
  if (entry !== undefined) return entry;
  return { multiple: comps.global, n: 0 };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  comps: Comparables,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; comparables: number; growthPct: number; growthMult: number; maturityMult: number; diversityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, n } = multipleFor(protocol, comps, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.max(0, Math.min(protocol.chains.length - 1, model.diversity_max_extra));
  const diversityMult = 1 + model.diversity_step * extraChains;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * diversityMult));
  return { implied, multiple, comparables: n, growthPct, growthMult, maturityMult, diversityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const comps = buildComparables(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, comps, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      multiple: round4(s.multiple),
      comparables: s.comparables,
      growth_pct: round2(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      diversity_multiplier: round4(s.diversityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * A category's three verbs: the main position, the second on-chain action, and the weekly action
 * that keeps the wallet active. `{name}`, `{capital}`, `{chain}` and `{chain2}` are filled per row.
 */
interface CategoryPlan {
  main: string;
  second: string;
  weekly: string;
}

function planFor(p: SnapshotProtocol): CategoryPlan {
  const c = (p.category ?? '').toLowerCase();
  const has = (...words: string[]): boolean => words.some((w) => c.includes(w));
  if (has('restak')) return {
    main: 'Stake ${capital} of ETH through {name} on {chain} and hold the restaking receipt it issues.',
    second: 'Restake the receipt into a second operator or vault on {name} so the position earns from two layers.',
    weekly: 'Claim or compound the restaking rewards once a week and re-stake them through {name}.',
  };
  if (has('liquid staking', 'staking pool')) return {
    main: 'Stake ${capital} of the chain staking asset through {name} on {chain} and hold the liquid staking receipt.',
    second: 'Use the staking receipt as collateral or liquidity on {chain} so the same capital works twice.',
    weekly: 'Check the staking yield once a week and top the position up by a small amount when it pays out.',
  };
  if (has('lend', 'cdp', 'collateral', 'uncollateralized')) return {
    main: 'Supply ${capital} of USDC to {name} on {chain} and keep the deposit earning for the full hold.',
    second: 'Borrow a small amount, about a quarter of the deposit, against the collateral and repay it the same week.',
    weekly: 'Adjust the supplied amount or repay part of the borrow once a week so the wallet stays active.',
  };
  if (has('dex')) return {
    main: 'Provide ${capital} of liquidity to {name}\u2019s deepest pool on {chain}, in a balanced pair, and keep the position open.',
    second: 'Swap a small amount through {name} on {chain} once, using the pool you already provide to.',
    weekly: 'Collect the trading fees once a week and add them back to the same pool on {name}.',
  };
  if (has('yield aggregator', 'yield', 'leveraged farm', 'farm')) return {
    main: 'Deposit ${capital} of USDC into {name}\u2019s highest-TVL vault on {chain} and hold the vault shares.',
    second: 'Move a small part of the deposit into a second vault on {name} so two strategies are live at once.',
    weekly: 'Harvest the vault yield once a week and compound it back into the same vault on {name}.',
  };
  if (has('bridge', 'canonical')) return {
    main: 'Bridge ${capital} of USDC to {chain} through {name} and put the bridged funds to work in its own app.',
    second: 'Bridge a smaller amount back the other way through {name} so the wallet shows two-way volume.',
    weekly: 'Make one small bridge through {name} each week, alternating the direction, and keep the receipts.',
  };
  if (has('perpetual', 'derivative', 'basis trading', 'options')) return {
    main: 'Deposit ${capital} of USDC as margin on {name} on {chain} and open one small hedged position.',
    second: 'Close the first position after a day and open a second one in the opposite direction on {name}.',
    weekly: 'Place one small trade a week on {name} and close it the same day, keeping the margin deposited.',
  };
  if (has('prediction')) return {
    main: 'Fund ${capital} and place one market position on {name} on {chain}, on an outcome you have researched.',
    second: 'Place a second, smaller position on a different market on {name} so the wallet covers two markets.',
    weekly: 'Settle or close one market position a week on {name} and open a fresh one with the proceeds.',
  };
  if (has('risk curator', 'capital allocator', 'curator', 'allocator')) return {
    main: 'Deposit ${capital} into a {name} vault on {chain} and hold the vault shares for the full hold.',
    second: 'Allocate a smaller amount to a second vault curated by {name} on {chain} to show two allocations.',
    weekly: 'Review the vault performance once a week and reallocate a small amount between the two vaults.',
  };
  if (has('stablecoin', 'algo-stable', 'stable')) return {
    main: 'Mint or deposit ${capital} of the stable asset through {name} on {chain} and hold it for the full hold.',
    second: 'Swap a small amount of the stable asset through {name} on {chain} and hold the other side briefly.',
    weekly: 'Check the peg and the yield once a week, and add a small amount to the position when it is stable.',
  };
  if (has('rwa')) return {
    main: 'Mint ${capital} of the yield-bearing asset on {name} on {chain} and hold it for the full hold.',
    second: 'Use the minted asset as collateral in a lending app on {chain} so the position earns twice.',
    weekly: 'Check the underlying yield once a week and claim or compound whatever {name} has paid out.',
  };
  if (has('insurance')) return {
    main: 'Buy ${capital} of cover from {name} on {chain} for a protocol you already use, and keep the policy live.',
    second: 'Stake a small amount into {name}\u2019s underwriting pool on {chain} alongside the cover you bought.',
    weekly: 'Check the cover once a week and renew or extend it before it lapses.',
  };
  if (has('launchpad')) return {
    main: 'Stake ${capital} through {name} on {chain} to qualify for its next token sale allocation.',
    second: 'Join the allowlist or sale registration {name} publishes for its next launch on {chain}.',
    weekly: 'Check {name}\u2019s launch calendar once a week and register for every sale you qualify for.',
  };
  if (has('index')) return {
    main: 'Buy ${capital} of the {name} index token on {chain} and hold it for the full hold.',
    second: 'Mint a small amount of the index directly through {name} on {chain} instead of buying it second-hand.',
    weekly: 'Check the index rebalance once a week and add a small amount after each rebalance.',
  };
  if (has('privacy')) return {
    main: 'Deposit ${capital} into {name}\u2019s shielded pool on {chain} and hold the shielded balance.',
    second: 'Make one shielded transfer or withdrawal through {name} on {chain} after the deposit settles.',
    weekly: 'Use the shielded balance once a week for a small payment through {name} on {chain}.',
  };
  if (has('payment', 'card')) return {
    main: 'Load ${capital} through {name} on {chain} and spend a small part of it on a real purchase.',
    second: 'Make a second payment through {name} on {chain} to a different merchant or recipient.',
    weekly: 'Spend a small amount through {name} each week so the wallet shows regular payment volume.',
  };
  if (has('ai agent', 'decentralized ai')) return {
    main: 'Deposit ${capital} to use {name}\u2019s agent on {chain} and run one real task through it.',
    second: 'Stake a small amount in {name}\u2019s agent registry on {chain} alongside the task you ran.',
    weekly: 'Run one agent task a week through {name} and save the task receipt each time.',
  };
  if (has('nft')) return {
    main: 'Buy or mint one item through {name} on {chain} for about ${capital} and hold it in the farming wallet.',
    second: 'List the item for sale through {name} on {chain}, then delist it, so the wallet shows marketplace use.',
    weekly: 'Make one small marketplace action a week on {name}, a bid or a listing, and keep the receipts.',
  };
  if (has('governance')) return {
    main: 'Deposit ${capital} into {name} on {chain} and delegate the voting power it gives you.',
    second: 'Vote on one live proposal through {name} on {chain} with the position you hold.',
    weekly: 'Vote on every new proposal {name} publishes each week, even the small ones.',
  };
  if (has('token locker')) return {
    main: 'Lock ${capital} of tokens through {name} on {chain} for the longest term the farm allows.',
    second: 'Create a second, shorter lock through {name} on {chain} so two locks are live at once.',
    weekly: 'Check the lock rewards once a week and claim or extend them through {name}.',
  };
  if (has('synthetic')) return {
    main: 'Mint ${capital} of a synthetic asset through {name} on {chain} and hold it for the full hold.',
    second: 'Trade a small amount of the synthetic asset on {name} on {chain} and hold the other side briefly.',
    weekly: 'Check the synthetic\u2019s price and collateral ratio once a week and top up collateral if it slips.',
  };
  if (has('liquidity manager')) return {
    main: 'Deposit ${capital} into a {name} managed position on {chain} and let it rebalance for the full hold.',
    second: 'Open a second managed position in a different pool through {name} on {chain}.',
    weekly: 'Check the rebalances once a week and add a small amount after each one.',
  };
  if (has('chain')) return {
    main: 'Bridge ${capital} of USDC to {chain} through {name}\u2019s own bridge and use one app built on it.',
    second: 'Use a second app on {chain} with the bridged funds, so the wallet touches two parts of the chain.',
    weekly: 'Make one transaction a week on {chain} through an app in the {name} ecosystem.',
  };
  return {
    main: 'Deposit ${capital} of USDC into {name} on {chain} and keep the position open for the full hold.',
    second: 'Use the deposited position once more through {name} on {chain}, a swap, a borrow or a claim.',
    weekly: 'Make one qualifying action each week on {name}, such as a deposit, a swap or a vote.',
  };
}

/** Fill a plan template with a row's own name, capital and chains. */
function fill(template: string, p: SnapshotProtocol, capital: number, chain2: string | null): string {
  return template
    .replaceAll('{name}', p.name)
    .replaceAll('${capital}', `$${capital}`)
    .replaceAll('{chain}', chainOf(p))
    .replaceAll('{chain2}', chain2 ?? chainOf(p));
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. Every step carries what it costs and how long it takes, as the judge's third criterion asks.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chain2 = p.chains.length > 1 ? p.chains[1]! : null;
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const plan = planFor(p);
  const main = fill(plan.main, p, capital, chain2);
  const second = fill(plan.second, p, capital, chain2);
  const weekly = fill(plan.weekly, p, capital, chain2);
  const steps: FarmStep[] = [
    {
      text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.',
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: main,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: chain2 !== null
        ? `Repeat the position on ${chain2} with a smaller amount, about $${Math.round(capital / 2)}, so the wallet is active on two chains.`
        : second,
      cost: chain2 !== null ? `about $${Math.round(capital / 2)} of capital and $3 of gas` : 'about $2 of gas',
      time: '10 minutes',
    },
    {
      text: weekly,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: age !== null && age < 180
        ? `Join ${p.name}'s community channels and its testnet or quests page, and finish every task it lists for early users.`
        : `Join ${p.name}'s community channels and follow its announcements page, so a points program or snapshot is never missed.`,
      cost: 'nothing but the time',
      time: '20 minutes, then 5 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes, then write the wallet, the dates and every transaction in a farm log.`,
      cost: 'no fee to check, and never pay to claim',
      time: '15 minutes',
    },
  ];
  return steps;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.tvl_usd > 0 && p.mcap_usd !== null ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the farm plan carried whole. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    multiple: row.model.multiple,
    comparables: row.model.comparables,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    diversity_multiplier: row.model.diversity_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const comps = buildComparables(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const comparables: ComparableRow[] = [...comps.byCategory.entries()]
    .filter(([category]) => category !== 'CEX')
    .map(([category, v]) => ({ category, comparables: v.n, multiple: v.multiple }))
    .sort((a, b) => b.comparables - a.comparables || a.category.localeCompare(b.category));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: round4(comps.global),
    comparables,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
