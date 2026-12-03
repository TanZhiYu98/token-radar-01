// Farm plans: 7 concrete steps per ranked protocol, each with a dollar cost and
// a time, computed from the protocol's own chains, TVL, age and category.
// Written fresh from docs/pseudocode.md. Chain gas figures are chain metadata,
// not protocol names.

import type { Protocol } from './snapshot.ts';
import { ageDays } from './snapshot.ts';

/** Typical cost of one simple transaction on a chain, in USD. */
const GAS: Record<string, number> = {
  Ethereum: 4.0,
  Bitcoin: 2.0,
  Tron: 1.0,
  Binance: 0.1,
  Solana: 0.01,
  Sui: 0.01,
  Aptos: 0.01,
  Algorand: 0.01,
  Stellar: 0.01,
  Base: 0.05,
  Arbitrum: 0.05,
  Optimism: 0.05,
  Ink: 0.05,
  Unichain: 0.05,
  Linea: 0.05,
  Scroll: 0.05,
  Blast: 0.05,
  Mode: 0.05,
  Mantle: 0.05,
  'zkSync Era': 0.05,
  Monad: 0.05,
  Plasma: 0.05,
  Sonic: 0.05,
};
const GAS_DEFAULT = 0.25;

export interface Step {
  text: string;
  cost_usd: number;
  minutes: number;
  days?: number;
  day: number | string;
  tx: number;
}

export interface Plan {
  steps: Step[];
  farm_steps: string[];
  total: { cost_usd: number; minutes: number; days: number };
  totals: { spend: number; capital: number; tx: number; hours: number; hold: number };
}

type Arch =
  | 'vault'
  | 'lending'
  | 'stable'
  | 'dex'
  | 'perps'
  | 'basis'
  | 'rwa'
  | 'chain'
  | 'predict'
  | 'cover'
  | 'generic';

const ARCH_BY_CATEGORY: Record<string, Arch> = {
  'Risk Curators': 'vault',
  'Onchain Capital Allocator': 'vault',
  Yield: 'vault',
  'Yield Aggregator': 'vault',
  'Liquidity Manager': 'vault',
  'Staking Pool': 'vault',
  Restaking: 'vault',
  'Governance Incentives': 'vault',
  Farm: 'vault',
  Lending: 'lending',
  'Collateral Markets': 'lending',
  'CDP Manager': 'lending',
  'Uncollateralized Lending': 'lending',
  'Interest Rate Derivatives': 'lending',
  CDP: 'stable',
  'Stablecoin Wrapper': 'stable',
  'Dual-Token Stablecoin': 'stable',
  Dexs: 'dex',
  'OTC Marketplace': 'dex',
  Derivatives: 'perps',
  'Options Vault': 'perps',
  'Basis Trading': 'basis',
  RWA: 'rwa',
  CeDeFi: 'rwa',
  Payments: 'rwa',
  Chain: 'chain',
  'Prediction Market': 'predict',
  Insurance: 'cover',
};

const CORE_ACTION: Record<Arch, (cap: string) => string> = {
  vault: (cap) => `Deposit ${cap} into its largest USDC vault`,
  lending: (cap) =>
    `Supply ${cap} USDC, then borrow up to 30% loan-to-value in a stablecoin and re-supply it`,
  stable: (cap) => `Mint or acquire ${cap} of the stablecoin, then stake it in the savings module`,
  dex: (cap) => `Provide ${cap} of liquidity to the deepest stable pair`,
  perps: (cap) => `Deposit ${cap} as margin and open one 1x hedged position`,
  basis: (cap) => `Mint or deposit ${cap} of the yield token`,
  rwa: (cap) => `Complete KYC and the whitelist, then mint the smallest tranche with ${cap}`,
  chain: (cap) => `Bridge ${cap} in and use three native apps on the chain`,
  predict: (cap) => `Open five positions of ${cap} each on the most liquid market`,
  cover: (cap) => `Buy cover, or underwrite it, for ${cap}`,
  generic: (cap) => `Deposit ${cap} into the protocol`,
};

const WEEKLY_ACT: Record<Arch, string> = {
  vault: 'top up the vault and claim any rewards',
  lending: 'check the borrow rate and rebalance the supply',
  stable: 'restake the accrued yield',
  dex: 'collect the fees and rebalance the pair',
  perps: 'check the margin and roll the hedge',
  basis: 'claim the basis yield and redeposit it',
  rwa: 'check the tranche net asset value and the statements',
  chain: 'use the three apps again',
  predict: 'settle positions and open new ones',
  cover: 'check cover utilisation',
  generic: 'check the position and harvest any rewards',
};

const SECOND_PRODUCT: Record<Arch, string> = {
  vault: 'its second-largest vault',
  lending: 'a second lending market on the same protocol',
  stable: "the protocol's savings module",
  dex: 'a second pair on the same exchange',
  perps: 'a second hedged position',
  basis: "the protocol's second yield token",
  rwa: 'a second tranche',
  chain: 'a fourth native app',
  predict: 'five more positions on a second market',
  cover: 'a second cover policy',
  generic: 'a second product of the protocol',
};

export function fmtUsd(n: number): string {
  if (n >= 1000) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${(Math.round(n * 100) / 100).toFixed(2)}`;
}

/** $2.75B / $46.9M / $789K / $450 for display inside step text. */
export function fmtBig(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

function fmtTime(s: Pick<Step, 'minutes' | 'days'>): string {
  const mins =
    s.minutes >= 60
      ? `${(s.minutes / 60).toFixed(s.minutes % 60 === 0 ? 0 : 1)}h`
      : `${s.minutes} min`;
  if (s.days !== undefined && s.days > 0) return `about ${mins} hands-on over ${s.days} days`;
  return mins;
}

function ceil50(x: number): number {
  return Math.ceil(x / 50) * 50;
}

function round50(x: number): number {
  return Math.round(x / 50) * 50;
}

function gasOf(chain: string): number {
  return GAS[chain] ?? GAS_DEFAULT;
}

/** One step as a board string: text + cost + time, cut to 600 chars at a word boundary. */
export function stepString(s: Step): string {
  const full = `${s.text} Day ${s.day}. ${s.tx} tx. Cost: ${fmtUsd(s.cost_usd)}. Time: ${fmtTime(s)}.`.trim();
  if (full.length <= 600) return full;
  const cut = full.slice(0, 597);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 400 ? cut.slice(0, lastSpace) : cut).trimEnd() + '...';
}

/**
 * Build the 7-step plan for a ranked protocol. `gMed` is the protocol's
 * category 7-day median (or the global one), for the verify step.
 */
export function farmPlan(
  p: Protocol,
  asOf: string,
  gMed: number,
): Plan {
  const age = ageDays(asOf, p.listed_at);
  const home =
    p.chains.length === 0
      ? { name: 'its main chain', gas: GAS_DEFAULT }
      : p.chains
          .map((c) => ({ name: c, gas: gasOf(c) }))
          .sort((a, b) => a.gas - b.gas || 0)[0]!;
  const gas = home.gas;
  const hold = age === null ? 90 : age < 180 ? 120 : age <= 730 ? 90 : 60;
  const weeks = Math.ceil(hold / 7);
  const tx = { fund: 2, verify: 0, core: 2, weekly: weeks, breadth: 2, exit: 1, close: 0 };
  const txs = Object.values(tx).reduce((total, count) => total + count, 0);
  const tier = p.tvl_usd < 25e6 ? 250 : p.tvl_usd < 100e6 ? 500 : p.tvl_usd < 1e9 ? 1000 : 2000;
  const capital = Math.max(tier, ceil50((gas * txs) / 0.02));
  const exitTvl = Math.round((0.8 * p.tvl_usd) / 1e5) / 10; // $0.1M units
  const arch: Arch = ARCH_BY_CATEGORY[p.category ?? ''] ?? 'generic';
  const capStr = fmtUsd(capital);
  const gText =
    p.change_7d === null
      ? 'no 7-day report'
      : `${p.change_7d.toFixed(1)}% vs its ${p.category ?? 'Other'} median ${gMed.toFixed(1)}%`;

  const steps: Step[] = [];
  // 1 Fund
  const bridge = home.name !== 'Ethereum' && gas < 1 ? 5 : 0;
  steps.push({
    text: `Fund a fresh wallet on ${home.name} with ${capStr} USDC plus ${fmtUsd(gas * txs)} for gas.`,
    day: 0, tx: tx.fund,
    cost_usd: Math.round((gas * tx.fund + bridge) * 100) / 100,
    minutes: 20,
  });
  // 2 Verify
  steps.push({
    text: `Open ${p.name} from its DefiLlama page (listed ${p.listed_at ?? 'unknown'}); confirm TVL near ${fmtBig(p.tvl_usd)} and the 7-day move ${gText}.`,
    day: 0, tx: tx.verify,
    cost_usd: 0,
    minutes: 10,
  });
  // 3 Core action
  const fee = arch === 'dex' || arch === 'perps' ? Math.round(capital * 0.001 * 100) / 100 : 0;
  steps.push({
    text: `${CORE_ACTION[arch](capStr)}.${arch === 'rwa' ? ' Allow +1–3 days for KYC.' : ''}`,
    day: 1, tx: tx.core,
    cost_usd: Math.round((gas * tx.core + fee) * 100) / 100,
    minutes: arch === 'rwa' || arch === 'chain' ? 45 : 30,
    days: arch === 'rwa' ? 3 : undefined,
  });
  // 4 Recur
  steps.push({
    text: `Once a week for ${weeks} weeks: ${WEEKLY_ACT[arch]}.`,
    day: `7–${hold}`, tx: tx.weekly,
    cost_usd: Math.round(gas * tx.weekly * 100) / 100,
    minutes: 10 * weeks,
    days: hold,
  });
  // 5 Breadth
  if (p.chains.length >= 2) {
    const second = [...p.chains]
      .map((c) => ({ name: c, gas: gasOf(c) }))
      .sort((a, b) => a.gas - b.gas || 0)[1]!;
    steps.push({
      text: `Repeat a ${fmtUsd(round50(capital / 2))} position on ${second.name} to spread the airdrop footprint.`,
      day: 2, tx: tx.breadth,
      cost_usd: Math.round(gas * tx.breadth * 100) / 100,
      minutes: 15,
    });
  } else {
    steps.push({
      text: `Use a second product of ${p.name} (${SECOND_PRODUCT[arch]}) with ${fmtUsd(round50(capital / 2))} to spread the airdrop footprint.`,
      day: 2, tx: tx.breadth,
      cost_usd: Math.round(gas * tx.breadth * 100) / 100,
      minutes: 15,
    });
  }
  // 6 Risk / exit
  steps.push({
    text: `Withdraw if TVL drops below ${fmtBig(exitTvl * 1e6)} or a 7-day move is worse than -25%; never sign approvals outside the official app.`,
    day: `0–${hold}`, tx: tx.exit,
    cost_usd: Math.round(gas * tx.exit * 100) / 100,
    minutes: 5 * weeks,
  });
  // 7 Close (totals from steps 1-6)
  const gasSum = steps.reduce((a, s) => a + s.cost_usd, 0);
  const minSum = steps.reduce((a, s) => a + s.minutes, 0);
  steps.push({
    text: `Total: ${capStr} at risk, about ${fmtUsd(gasSum)} in gas and fees, about ${fmtTime({ minutes: minSum + 15 })} hands-on over ${hold} days. Claim only from the protocol's own page and log every transaction.`,
    day: hold, tx: tx.close,
    cost_usd: 0,
    minutes: 15,
  });
  const farm_steps = steps.map(stepString);
  return {
    steps,
    farm_steps,
    totals: { spend: Math.round(gasSum * 100) / 100, capital, tx: txs, hours: (minSum + 15) / 60, hold },
    total: {
      cost_usd: Math.round((capital + gasSum) * 100) / 100,
      minutes: minSum + 15,
      days: hold,
    },
  };
}
