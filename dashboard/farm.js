// Shared farm plan builder.
import { ageDays, fmtBig, fmtTime, fmtUsd } from './farm-format.js';
const cents = (usd) => Math.round(usd * 100) / 100;

export const GAS = {
  Ethereum: 4, Bitcoin: 2, Tron: 1, Binance: 0.1,
  Solana: 0.01, Sui: 0.01, Aptos: 0.01, Algorand: 0.01, Stellar: 0.01,
  Base: 0.05, Arbitrum: 0.05, Optimism: 0.05, Ink: 0.05, Unichain: 0.05,
  Linea: 0.05, Scroll: 0.05, Blast: 0.05, Mode: 0.05, Mantle: 0.05,
  'zkSync Era': 0.05, Monad: 0.05, Plasma: 0.05, Sonic: 0.05,
};
const GAS_DEFAULT = 0.25;

const ARCH_BY_CATEGORY = Object.fromEntries(Object.entries({
  vault: ['Risk Curators', 'Onchain Capital Allocator', 'Yield', 'Yield Aggregator', 'Liquidity Manager',
    'Staking Pool', 'Restaking', 'Governance Incentives', 'Farm'],
  lending: ['Lending', 'Collateral Markets', 'CDP Manager', 'Uncollateralized Lending', 'Interest Rate Derivatives'],
  stable: ['CDP', 'Stablecoin Wrapper', 'Dual-Token Stablecoin'],
  dex: ['Dexs', 'OTC Marketplace'], perps: ['Derivatives', 'Options Vault'],
  basis: ['Basis Trading'], rwa: ['RWA', 'CeDeFi', 'Payments'],
  chain: ['Chain'], predict: ['Prediction Market'], cover: ['Insurance'],
}).flatMap(([arch, categories]) => categories.map((category) => [category, arch])));

const CORE_ACTION = {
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

const WEEKLY_ACT = {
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

const SECOND_PRODUCT = {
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

export function stepString(s) {
  const full = `${s.text} Day ${s.day}. ${s.tx} tx. Cost: ${fmtUsd(s.cost_usd)}. Time: ${fmtTime(s)}.`.trim();
  if (full.length <= 600) return full;
  const cut = full.slice(0, 597);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 400 ? cut.slice(0, lastSpace) : cut).trimEnd() + '...';
}

export function farmPlan(p, asOf, gMed) {
  const age = ageDays(asOf, p.listed_at);
  const [home = { name: 'its main chain', gas: GAS_DEFAULT }, second] = p.chains
    .map((name) => ({ name, gas: GAS[name] ?? GAS_DEFAULT }))
    .sort((a, b) => a.gas - b.gas);
  const gas = home.gas;
  const hold = age === null ? 90 : age < 180 ? 120 : age <= 730 ? 90 : 60;
  const weeks = Math.ceil(hold / 7);
  const [fund, core, expand, exit] = [2, 2, 2, 1];
  const txs = weeks + fund + core + expand + exit;
  const tier = p.tvl_usd < 25e6 ? 250 : p.tvl_usd < 100e6 ? 500 : p.tvl_usd < 1e9 ? 1000 : 2000;
  const capital = Math.max(tier, Math.ceil(gas * txs / 0.02 / 50) * 50);
  const exitTvl = Math.round((0.8 * p.tvl_usd) / 1e5) / 10;
  const arch = ARCH_BY_CATEGORY[p.category ?? ''] ?? 'generic';
  const capStr = fmtUsd(capital);
  const gText =
    p.change_7d === null
      ? 'no 7-day report'
      : `${p.change_7d.toFixed(1)}% vs its ${p.category ?? 'Other'} median ${gMed.toFixed(1)}%`;

  const bridge = home.name !== 'Ethereum' && gas < 1 ? 5 : 0;
  const fee = arch === 'dex' || arch === 'perps' ? cents(capital * 0.001) : 0;
  const half = fmtUsd(Math.round(capital / 100) * 50);
  const breadth = second
    ? `Repeat a ${half} position on ${second.name}`
    : `Use a second product of ${p.name} (${SECOND_PRODUCT[arch]}) with ${half}`;
  const step = (text, day, tx, minutes, extra = 0, days) =>
    ({ text, day, tx, cost_usd: cents(gas * tx + extra), minutes, days });
  const steps = [
    step(`Fund a fresh wallet on ${home.name} with ${capStr} USDC plus ${fmtUsd(gas * txs)} for gas.`,
      0, fund, 20, bridge),
    step(`Open ${p.name} from its DefiLlama page (listed ${p.listed_at ?? 'unknown'}); confirm TVL near ${fmtBig(p.tvl_usd)} and the 7-day move ${gText}.`,
      0, 0, 10),
    step(`${CORE_ACTION[arch](capStr)}.${arch === 'rwa' ? ' Allow +1–3 days for KYC.' : ''}`,
      1, core, arch === 'rwa' || arch === 'chain' ? 45 : 30, fee, arch === 'rwa' ? 3 : undefined),
    step(`Once a week for ${weeks} weeks: ${WEEKLY_ACT[arch]}.`, `7–${hold}`, weeks, 10 * weeks, 0, hold),
    step(`${breadth} to spread the airdrop footprint.`, 2, expand, 15),
    step(`Withdraw if TVL drops below ${fmtBig(exitTvl * 1e6)} or a 7-day move is worse than -25%; never sign approvals outside the official app.`,
      `0–${hold}`, exit, 5 * weeks),
  ];
  const spend = steps.reduce((a, s) => a + s.cost_usd, 0);
  const minutes = steps.reduce((a, s) => a + s.minutes, 15);
  steps.push(step(
    `Total: ${capStr} at risk, about ${fmtUsd(spend)} in gas and fees, about ${fmtTime({ minutes })} hands-on over ${hold} days. Claim only from the protocol's own page and log every transaction.`,
    hold, 0, 15));
  return {
    steps,
    farm_steps: steps.map(stepString),
    totals: { spend: cents(spend), capital, tx: txs, hours: minutes / 60, hold },
    total: { cost_usd: cents(capital + spend), minutes, days: hold },
  };
}

export function rebuildPlans(D, growth) {
  const mismatched = new Set();
  for (const row of D.rows) {
    const median = growth.medians[row.category ?? 'Other'] ?? growth.global;
    const plan = farmPlan(row, D.meta.as_of, median);
    if (plan.farm_steps.join('\n') !== row.farm_steps.join('\n') ||
        Object.keys(plan.totals).some((key) => plan.totals[key] !== row.totals[key])) mismatched.add(row.slug);
  }
  return { checked: D.rows.length, mismatches: mismatched.size, mismatched };
}
