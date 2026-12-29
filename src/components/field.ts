/** Words for what happened at a real interview or test. */
import type { FieldOutcome, FieldStage } from '../../shared/views';

export const STAGE: Record<FieldStage, string> = { interview: 'Interview', test: 'Written or online test', psychometric: 'Psychometric test', medical: 'Medical' };
export const OUTCOME: Record<FieldOutcome, string> = { waiting: 'No result yet', next: 'Through to the next step', selected: 'Selected', not_selected: 'Not selected' };
