import { capApplies, evaluateCoverage, type CoverageInput, type CoverageResult } from './engine';
import type { PlanRules } from './schema';

export type SimulatedAct = {
  serviceCode: string | null;
  category: string;
  department?: string | null;
  quantity: number;
  unitPrice: number;
};

export type SimulationContext = {
  day: string;
  emergency: boolean;
  voucher: 'valid' | 'missing';
  isDayLaborer: boolean;
  priorAuthorization: CoverageInput['context']['priorAuthorization'];
  /** Hospital days already used when the scenario starts. */
  hospitalDaysUsed: number;
};

export type Simulation = {
  acts: CoverageResult[];
  total: number;
  patient: number;
  /** Covered by the package: already paid by its price. */
  packaged: number;
  /** Billed to the payer act by act, on top of the package. */
  perAct: number;
};

/**
 * Scenario of acts run through the engine before a plan is activated
 * (docs/modules/conv.md section 5). Each act consumes caps and hospital days
 * for the next ones, as a real stay would. Nothing is recorded.
 */
export function simulatePlan(
  plan: PlanRules,
  acts: readonly SimulatedAct[],
  context: SimulationContext,
): Simulation {
  const byCap: Record<string, number> = {};
  let hospitalDaysUsed = context.hospitalDaysUsed;
  const results = acts.map((act) => {
    const line: CoverageInput['line'] = {
      serviceCode: act.serviceCode,
      category: act.category,
      department: act.department ?? null,
      quantity: act.quantity,
      unitPrice: act.unitPrice,
      currency: plan.currency,
      performedAt: `${context.day}T12:00:00.000Z`,
    };
    const result = evaluateCoverage({
      plan,
      ruleVersion: 'simulation',
      line,
      beneficiary: { status: 'active', validFrom: context.day, validUntil: null },
      consumption: { byCap, hospitalDaysUsed },
      context: {
        emergency: context.emergency,
        voucher: context.voucher,
        priorAuthorization: context.priorAuthorization,
        isDayLaborer: context.isDayLaborer,
      },
    });
    for (const cap of plan.caps) {
      if (capApplies(cap, line)) byCap[cap.id] = (byCap[cap.id] ?? 0) + result.thirdPartyShare;
    }
    if (act.category === 'bed_day') hospitalDaysUsed += act.quantity;
    return result;
  });
  const sum = (pick: (r: CoverageResult) => number) => results.reduce((s, r) => s + pick(r), 0);
  return {
    acts: results,
    total: sum((r) => r.patientShare + r.thirdPartyShare),
    patient: sum((r) => r.patientShare),
    packaged: sum((r) => (r.billing === 'package' ? r.thirdPartyShare : 0)),
    perAct: sum((r) => (r.billing === 'per_act' ? r.thirdPartyShare : 0)),
  };
}
