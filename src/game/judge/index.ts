import { heuristicJudge } from './heuristic'

/**
 * One bench, fully deterministic. Speeches are scored from the words on the record and every
 * spoken ruling comes out of the authored script table, so a match replays identically and the
 * voice-over library can be pre-rendered. `JudgeResolver` stays the seam: a server-authoritative
 * judge for networked play implements the same shape and nothing above it has to change.
 */
export const createResolver = (): typeof heuristicJudge => heuristicJudge

export { heuristicJudge }
export { scoreArgument, moodLabel, affinityFor } from './heuristic'
export { bucketFor } from './buckets'
export type { JudgeRequest, JudgeResolver } from './types'
export type { BenchBucket } from './buckets'
