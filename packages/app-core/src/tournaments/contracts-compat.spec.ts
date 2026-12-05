import type { TournamentPlan as ContractPlan } from '@edgepong/contracts';
import type { StageId, TournamentPlan as DomainPlan } from '@edgepong/domain/tournament';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { TournamentPlan as ContractPlanSchema } from '@edgepong/contracts';
import { toDomainPlan } from './plan-check.js';

type ContractStage = ContractPlan['stages'][number];

/** A contract stage with the two differences `toDomainPlan` bridges: the `StageId` brand, an exact `advance?`. */
type BridgedStage = Omit<ContractStage, 'stageId' | 'advance'> & {
  readonly stageId: StageId;
  readonly advance?: NonNullable<ContractStage['advance']>;
};

// Compile-time proof that the zod-only contract plan is a domain plan but for what `toDomainPlan` bridges (spec 4b
// §7, 4a §4.1): any other drift fails `pnpm typecheck`.
describe('contracts ↔ domain: TournamentPlan', () => {
  it('the contract type is the schema type', () => {
    expectTypeOf<z.infer<typeof ContractPlanSchema>>().toEqualTypeOf<ContractPlan>();
  });

  it('a contract plan with the bridged stage fields is a domain plan', () => {
    expectTypeOf<{ readonly stages: readonly BridgedStage[] }>().toExtend<DomainPlan>();
  });

  it('toDomainPlan takes a contract plan and gives a domain plan', () => {
    expectTypeOf(toDomainPlan).parameter(0).toEqualTypeOf<ContractPlan>();
    expectTypeOf(toDomainPlan).returns.toEqualTypeOf<DomainPlan>();
  });

  it('toDomainPlan keeps every field and drops an advance given as undefined', () => {
    const advance = { kind: 'top-per-group', count: 2 } as const;
    const plan: ContractPlan = {
      stages: [
        { stageId: 'grp', formatId: 'round-robin-groups', config: { a: 1 }, advance },
        { stageId: 'ko', formatId: 'single-elimination', config: {}, advance: undefined },
      ],
    };
    const stages = toDomainPlan(plan).stages;
    expect(stages).toEqual([
      { stageId: 'grp', formatId: 'round-robin-groups', config: { a: 1 }, advance },
      { stageId: 'ko', formatId: 'single-elimination', config: {} },
    ]);
    expect(stages[1]).not.toHaveProperty('advance');
  });
});
