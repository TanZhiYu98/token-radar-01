export { farmPlan, stepString } from '../dashboard/farm.js';
export { fmtBig, fmtUsd, fmtTime } from '../dashboard/farm-format.js';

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
