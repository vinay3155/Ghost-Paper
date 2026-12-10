import crypto from 'node:crypto';
import { hmacSha256, sha256Hex } from '../crypto/primitives.ts';
import type { QuestionBankState } from './questionBank.ts';
import {
  FIXED_CONDITIONS,
  type DifficultyTier,
  type ExamPaper,
  type PaperQuestionView,
  type QuestionItem,
} from './types.ts';

// All 24 permutations of [0, 1, 2, 3] for deterministic option-order watermarking
export const OPTION_PERMUTATIONS: ReadonlyArray<readonly [number, number, number, number]> = (() => {
  const res: Array<[number, number, number, number]> = [];
  const permute = (arr: number[], l: number) => {
    if (l === arr.length - 1) {
      res.push([arr[0], arr[1], arr[2], arr[3]]);
      return;
    }
    for (let i = l; i < arr.length; i++) {
      [arr[l], arr[i]] = [arr[i], arr[l]];
      permute(arr, l + 1);
      [arr[l], arr[i]] = [arr[i], arr[l]];
    }
  };
  permute([0, 1, 2, 3], 0);
  return res;
})();

export function getOptionPermutationIndex(
  watermarkKey: Buffer,
  centerId: string,
  questionId: string
): number {
  const mac = hmacSha256(watermarkKey, `${centerId}:${questionId}`);
  return mac.readUInt32BE(0) % 24;
}

export function applyOptionPermutation(
  options: [string, string, string, string],
  permIndex: number
): [string, string, string, string] {
  const p = OPTION_PERMUTATIONS[permIndex % 24];
  return [options[p[0]], options[p[1]], options[p[2]], options[p[3]]];
}

export interface PaperGenerationStats {
  totalPapers: number;
  targetMeanDifficulty: number;
  actualMeanDifficulty: number;
  minPaperMeanDifficulty: number;
  maxPaperMeanDifficulty: number;
  difficultyStdDev: number;
  maxSetterExposureObserved: number;
  uniquePaperSignatures: number;
  meanPairwiseOverlap: number;
  maxPairwiseOverlapSampled: number;
  minQuestionUsage: number;
  maxQuestionUsage: number;
  meanQuestionUsage: number;
}

export interface PaperSetResult {
  papers: ExamPaper[];
  byCenterId: Map<string, ExamPaper>;
  watermarkMasterKey: Buffer;
  stats: PaperGenerationStats;
  questionUsageCounts: Map<string, number>;
}

export function generateAllPapers(
  bank: QuestionBankState,
  centerIds: string[],
  watermarkMasterKey = crypto.randomBytes(32)
): PaperSetResult {
  if (centerIds.length !== FIXED_CONDITIONS.TOTAL_CENTERS) {
    throw new Error(
      `Expected ${FIXED_CONDITIONS.TOTAL_CENTERS} center IDs, got ${centerIds.length}`
    );
  }

  // Group questions by [topicIndex][tier]
  const buckets = new Map<string, QuestionItem[]>();
  const tiers: DifficultyTier[] = ['Easy', 'Medium', 'Hard'];
  for (let t = 0; t < FIXED_CONDITIONS.TOTAL_TOPICS; t++) {
    const topicQuestions = bank.byTopic.get(t)!;
    for (const tier of tiers) {
      buckets.set(
        `${t}:${tier}`,
        topicQuestions.filter((q) => q.tier === tier)
      );
    }
  }

  // Compute global target difficulty per 90-question paper (30 Easy + 30 Medium + 30 Hard)
  let sumEasy = 0;
  let sumMed = 0;
  let sumHard = 0;
  let cEasy = 0;
  let cMed = 0;
  let cHard = 0;
  for (const q of bank.questions) {
    if (q.tier === 'Easy') {
      sumEasy += q.difficulty;
      cEasy++;
    } else if (q.tier === 'Medium') {
      sumMed += q.difficulty;
      cMed++;
    } else {
      sumHard += q.difficulty;
      cHard++;
    }
  }
  const targetTotalDifficulty =
    30 * (sumEasy / cEasy) + 30 * (sumMed / cMed) + 30 * (sumHard / cHard);

  const usageCounts = new Map<string, number>();
  for (const q of bank.questions) {
    usageCounts.set(q.questionId, 0);
  }

  const seenPaperFingerprints = new Set<string>();
  const papers: ExamPaper[] = [];
  const byCenterId = new Map<string, ExamPaper>();

  for (let cIdx = 0; cIdx < centerIds.length; cIdx++) {
    const centerId = centerIds[cIdx];
    const selected: QuestionItem[] = [];
    const selectedIds = new Set<string>();
    const setterCounts: Record<string, number> = {};
    const topicCounts: Record<string, number> = {};

    // Select 9 questions per topic (3 Easy, 3 Medium, 3 Hard) minimizing global reuse & capping setter <= 6
    for (let t = 0; t < FIXED_CONDITIONS.TOTAL_TOPICS; t++) {
      const topicLabel = bank.topics[t];
      topicCounts[topicLabel] = 0;
      for (const tier of tiers) {
        const pool = buckets.get(`${t}:${tier}`)!;
        // Rank candidates by lowest global usage + slight random jitter for diversity
        const candidates = pool
          .filter(
            (q) =>
              !selectedIds.has(q.questionId) &&
              (setterCounts[q.setterId] ?? 0) < FIXED_CONDITIONS.MAX_QUESTIONS_PER_SETTER_PAPER
          )
          .map((q) => ({
            q,
            score: (usageCounts.get(q.questionId) ?? 0) + Math.random() * 0.85,
          }))
          .sort((a, b) => a.score - b.score);

        let picked = 0;
        for (const cand of candidates) {
          if (picked === 3) break;
          const sc = setterCounts[cand.q.setterId] ?? 0;
          if (sc >= FIXED_CONDITIONS.MAX_QUESTIONS_PER_SETTER_PAPER) continue;
          selected.push(cand.q);
          selectedIds.add(cand.q.questionId);
          setterCounts[cand.q.setterId] = sc + 1;
          topicCounts[topicLabel]++;
          picked++;
        }
        if (picked !== 3) {
          throw new Error(
            `Failed to satisfy topic/setter constraint at center ${centerId}, topic ${t}, tier ${tier}`
          );
        }
      }
    }

    // Difficulty-balancing swap optimizer within same (topicIndex, tier)
    let curTotalDiff = selected.reduce((acc, q) => acc + q.difficulty, 0);
    for (let iter = 0; iter < 45; iter++) {
      const diffDelta = targetTotalDifficulty - curTotalDiff;
      if (Math.abs(diffDelta) <= 0.12) break;

      const slot = Math.floor(Math.random() * selected.length);
      const outQ = selected[slot];
      const pool = buckets.get(`${outQ.topicIndex}:${outQ.tier}`)!;

      let bestIn: QuestionItem | null = null;
      let bestErr = Math.abs(diffDelta);

      // Sample up to 16 candidates in the same bucket
      for (let probe = 0; probe < 16; probe++) {
        const cand = pool[Math.floor(Math.random() * pool.length)];
        if (selectedIds.has(cand.questionId)) continue;
        const candSetterCount = setterCounts[cand.setterId] ?? 0;
        const effectiveCount =
          cand.setterId === outQ.setterId ? candSetterCount - 1 : candSetterCount;
        if (effectiveCount >= FIXED_CONDITIONS.MAX_QUESTIONS_PER_SETTER_PAPER) {
          continue;
        }
        const newDiff = curTotalDiff - outQ.difficulty + cand.difficulty;
        const newErr = Math.abs(targetTotalDifficulty - newDiff);
        if (newErr < bestErr) {
          bestErr = newErr;
          bestIn = cand;
        }
      }

      if (bestIn) {
        selected[slot] = bestIn;
        selectedIds.delete(outQ.questionId);
        selectedIds.add(bestIn.questionId);
        setterCounts[outQ.setterId]--;
        setterCounts[bestIn.setterId] = (setterCounts[bestIn.setterId] ?? 0) + 1;
        curTotalDiff = curTotalDiff - outQ.difficulty + bestIn.difficulty;
      }
    }

    // Guarantee distinct question set across all 500 centers
    let sortedIds = selected.map((q) => q.questionId).sort();
    let fingerprint = sha256Hex(sortedIds.join(','));
    if (seenPaperFingerprints.has(fingerprint)) {
      // Force one safe swap in bucket 0 to break any theoretical collision
      const outQ = selected[0];
      const pool = buckets.get(`${outQ.topicIndex}:${outQ.tier}`)!;
      for (const cand of pool) {
        if (
          !selectedIds.has(cand.questionId) &&
          (setterCounts[cand.setterId] ?? 0) < FIXED_CONDITIONS.MAX_QUESTIONS_PER_SETTER_PAPER
        ) {
          selected[0] = cand;
          selectedIds.delete(outQ.questionId);
          selectedIds.add(cand.questionId);
          setterCounts[outQ.setterId]--;
          setterCounts[cand.setterId] = (setterCounts[cand.setterId] ?? 0) + 1;
          sortedIds = selected.map((q) => q.questionId).sort();
          fingerprint = sha256Hex(sortedIds.join(','));
          if (!seenPaperFingerprints.has(fingerprint)) break;
        }
      }
    }
    seenPaperFingerprints.add(fingerprint);

    for (const q of selected) {
      usageCounts.set(q.questionId, (usageCounts.get(q.questionId) ?? 0) + 1);
    }

    // Deterministic topic-ordered layout + option-order watermarking
    const orderedQuestions = [...selected].sort(
      (a, b) => a.topicIndex - b.topicIndex || a.questionId.localeCompare(b.questionId)
    );
    const questionIds = orderedQuestions.map((q) => q.questionId);
    const questionIndices = orderedQuestions.map(
      (q) => Number(q.questionId.slice(2)) - 1
    );
    const optionPermutations = orderedQuestions.map((q) =>
      getOptionPermutationIndex(watermarkMasterKey, centerId, q.questionId)
    );

    const totalDifficulty = Number(
      orderedQuestions.reduce((acc, q) => acc + q.difficulty, 0).toFixed(4)
    );
    const meanDifficulty = Number(
      (totalDifficulty / FIXED_CONDITIONS.QUESTIONS_PER_PAPER).toFixed(4)
    );
    const maxSetterExposure = Math.max(...Object.values(setterCounts));
    const paperId = `PPR-${String(cIdx + 1).padStart(3, '0')}`;
    const paperHash = sha256Hex(
      JSON.stringify({
        paperId,
        centerId,
        questionIds,
        optionPermutations,
      })
    );

    const paper: ExamPaper = {
      paperId,
      centerId,
      questionIds,
      questionIndices,
      topicCounts,
      setterCounts,
      maxSetterExposure,
      totalDifficulty,
      meanDifficulty,
      optionPermutations,
      paperHash,
    };

    papers.push(paper);
    byCenterId.set(centerId, paper);
  }

  // Compute fairness & overlap statistics
  const means = papers.map((p) => p.meanDifficulty);
  const actualMeanDifficulty =
    means.reduce((a, b) => a + b, 0) / means.length;
  const variance =
    means.reduce((a, m) => a + (m - actualMeanDifficulty) ** 2, 0) / means.length;
  const difficultyStdDev = Math.sqrt(variance);

  // Sample 1,000 distinct center pairs for overlap metric
  let overlapSum = 0;
  let maxOverlap = 0;
  const samplePairs = 1000;
  const paperSets = papers.map((p) => new Set(p.questionIds));
  for (let s = 0; s < samplePairs; s++) {
    const a = (s * 17) % papers.length;
    const b = (a + 1 + (s % (papers.length - 1))) % papers.length;
    let overlap = 0;
    for (const qid of paperSets[a]) {
      if (paperSets[b].has(qid)) overlap++;
    }
    overlapSum += overlap;
    if (overlap > maxOverlap) maxOverlap = overlap;
  }

  const usages = Array.from(usageCounts.values());
  const stats: PaperGenerationStats = {
    totalPapers: papers.length,
    targetMeanDifficulty: Number(
      (targetTotalDifficulty / FIXED_CONDITIONS.QUESTIONS_PER_PAPER).toFixed(4)
    ),
    actualMeanDifficulty: Number(actualMeanDifficulty.toFixed(4)),
    minPaperMeanDifficulty: Number(Math.min(...means).toFixed(4)),
    maxPaperMeanDifficulty: Number(Math.max(...means).toFixed(4)),
    difficultyStdDev: Number(difficultyStdDev.toFixed(5)),
    maxSetterExposureObserved: Math.max(...papers.map((p) => p.maxSetterExposure)),
    uniquePaperSignatures: seenPaperFingerprints.size,
    meanPairwiseOverlap: Number((overlapSum / samplePairs).toFixed(2)),
    maxPairwiseOverlapSampled: maxOverlap,
    minQuestionUsage: Math.min(...usages),
    maxQuestionUsage: Math.max(...usages),
    meanQuestionUsage: Number(
      (usages.reduce((a, b) => a + b, 0) / usages.length).toFixed(2)
    ),
  };

  return {
    papers,
    byCenterId,
    watermarkMasterKey,
    stats,
    questionUsageCounts: usageCounts,
  };
}

export function materializePaperView(
  paper: ExamPaper,
  bank: QuestionBankState
): PaperQuestionView[] {
  return paper.questionIds.map((qid, idx) => {
    const q = bank.byId.get(qid)!;
    const permIdx = paper.optionPermutations[idx];
    return {
      order: idx + 1,
      questionId: q.questionId,
      topic: q.topic,
      setterId: q.setterId,
      difficulty: q.difficulty,
      tier: q.tier,
      marks: q.marks,
      stem: q.stem,
      options: applyOptionPermutation(q.options, permIdx),
      permutationIndex: permIdx,
    };
  });
}
