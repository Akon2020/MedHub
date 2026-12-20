import { describe, expect, it } from 'vitest';
import { PLAN_B } from './fixtures/open-clinic';
import { planRules } from './schema';
import { simulatePlan, type SimulationContext } from './simulate';

const plan = planRules.parse(PLAN_B);
const context: SimulationContext = {
  day: '2026-11-10',
  emergency: false,
  voucher: 'valid',
  isDayLaborer: false,
  priorAuthorization: { status: 'none' },
  hospitalDaysUsed: 0,
};
const bed = { serviceCode: 'HOSP-J', category: 'bed_day', quantity: 1, unitPrice: 2000 };

describe('simulatePlan', () => {
  it('splits a scenario between the package, the payer and the patient', () => {
    const out = simulatePlan(
      plan,
      [
        { serviceCode: 'CONS-GEN', category: 'consultation', quantity: 1, unitPrice: 1000 },
        { serviceCode: 'SCANNER', category: 'imaging', quantity: 1, unitPrice: 15000 },
      ],
      { ...context, priorAuthorization: { status: 'approved', authorizedAmount: 12000 } },
    );
    expect(out).toMatchObject({ total: 16000, packaged: 1000, perAct: 12000, patient: 3000 });
  });

  it('moves the hospital days beyond the package to per act billing', () => {
    const out = simulatePlan(
      plan,
      Array.from({ length: 6 }, () => bed),
      context,
    );
    expect(out.packaged).toBe(5 * 2000);
    expect(out.perAct).toBe(2000);
  });

  it('consumes caps from one act to the next', () => {
    const capped = planRules.parse({
      ...PLAN_B,
      caps: [
        { id: 'drugs', scope: 'beneficiary', period: 'year', amount: 1500, categories: ['drug'] },
      ],
    });
    const drug = { serviceCode: 'MED', category: 'drug', quantity: 1, unitPrice: 1000 };
    const out = simulatePlan(capped, [drug, drug], context);
    expect(out.acts.map((a) => a.thirdPartyShare)).toEqual([1000, 500]);
  });
});
