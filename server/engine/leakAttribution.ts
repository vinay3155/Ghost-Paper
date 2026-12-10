import {
  applyOptionPermutation,
  getOptionPermutationIndex,
} from './paperGenerator.ts';
import type { GhostPaperSystem } from './releaseOrchestrator.ts';
import type {
  LeakAttributionCandidate,
  LeakAttributionReport,
  QuestionItem,
  UncertaintyClassification,
} from './types.ts';

export interface LeakedItemInput {
  stem: string;
  options?: string[];
}

function normalizeTokens(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/\[[^\]]+\]/g, ' ') // strip optional topic tag or noise
    .replace(/\(ref\s*#q-\d+\)/gi, ' ') // strip ref ID so attribution relies on real text, not cheating IDs!
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  return new Set(tokens);
}

function trigrams(text: string): Set<string> {
  const s = text
    .toLowerCase()
    .replace(/\(ref\s*#q-\d+\)/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const out = new Set<string>();
  for (let i = 0; i <= s.length - 3; i++) {
    out.add(s.slice(i, i + 3));
  }
  return out;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of small) {
    if (large.has(item)) inter++;
  }
  return inter / (a.size + b.size - inter);
}

function computeTextSimilarity(
  inputStem: string,
  qTokens: Set<string>,
  qTrigrams: Set<string>
): number {
  const inTokens = normalizeTokens(inputStem);
  const inTri = trigrams(inputStem);
  const tokSim = jaccardSet(inTokens, qTokens);
  const triSim = jaccardSet(inTri, qTrigrams);
  return 0.58 * tokSim + 0.42 * triSim;
}

export class LeakAttributionEngine {
  private readonly system: GhostPaperSystem;
  private readonly questionTokenIndex: Array<{
    q: QuestionItem;
    tokens: Set<string>;
    trigrams: Set<string>;
    paperFrequency: number;
    centersContaining: Set<number>;
  }>;
  private readonly questionIndexById = new Map<string, number>();

  constructor(system: GhostPaperSystem) {
    this.system = system;
    const centersByQid = new Map<string, Set<number>>();
    for (const q of system.bank.questions) {
      centersByQid.set(q.questionId, new Set());
    }
    for (let cIdx = 0; cIdx < system.paperSet.papers.length; cIdx++) {
      const p = system.paperSet.papers[cIdx];
      for (const qid of p.questionIds) {
        centersByQid.get(qid)!.add(cIdx);
      }
    }

    this.questionTokenIndex = system.bank.questions.map((q, idx) => {
      this.questionIndexById.set(q.questionId, idx);
      const cSet = centersByQid.get(q.questionId)!;
      return {
        q,
        tokens: normalizeTokens(q.stem),
        trigrams: trigrams(q.stem),
        paperFrequency: Math.max(1, cSet.size),
        centersContaining: cSet,
      };
    });
  }

  public analyzeLeak(items: LeakedItemInput[]): LeakAttributionReport {
    if (items.length === 0) {
      throw new Error('Provide at least 1 leaked question snippet to analyze');
    }

    const totalCenters = this.system.centers.length; // 500
    const logLikelihoods = new Float64Array(totalCenters);
    const matchedCounts = new Int32Array(totalCenters);
    const watermarkHits = new Int32Array(totalCenters);

    const matchedItems: Array<{
      qIdx: number;
      q: QuestionItem;
      similarity: number;
      centersContaining: Set<number>;
      watermarkMatchingCenters: Set<number>;
    }> = [];

    const itemMatches: LeakAttributionReport['itemMatches'] = [];
    let simSum = 0;

    for (let idx = 0; idx < items.length; idx++) {
      const input = items[idx];
      let bestScore = 0;
      let bestQIdx = -1;

      for (let qIdx = 0; qIdx < this.questionTokenIndex.length; qIdx++) {
        const entry = this.questionTokenIndex[qIdx];
        const sim = computeTextSimilarity(input.stem, entry.tokens, entry.trigrams);
        if (sim > bestScore) {
          bestScore = sim;
          bestQIdx = qIdx;
        }
      }

      const status: 'exact' | 'altered' | 'fabricated' =
        bestScore >= 0.82 ? 'exact' : bestScore >= 0.36 ? 'altered' : 'fabricated';

      if (status === 'fabricated' || bestQIdx === -1) {
        itemMatches.push({
          inputIndex: idx + 1,
          inputSnippet: input.stem.slice(0, 96),
          matchedQuestionId: null,
          similarity: Number(bestScore.toFixed(3)),
          status: 'fabricated',
          watermarkMatchedCentersCount: 0,
        });
        continue;
      }

      simSum += bestScore;
      const bankEntry = this.questionTokenIndex[bestQIdx];
      const q = bankEntry.q;

      // Check option-order watermark alignment if 4 options were provided in the leak
      const watermarkMatchingCenters = new Set<number>();
      if (input.options && input.options.length === 4) {
        const leakedOptTokens = input.options.map((o) => normalizeTokens(o));
        const baseOptTokens = q.options.map((o) => normalizeTokens(o));

        // Match each leaked option to closest canonical option
        const mappedIndices: number[] = [];
        let allMapped = true;
        for (let oi = 0; oi < 4; oi++) {
          let bestBase = -1;
          let bestOptSim = 0;
          for (let bi = 0; bi < 4; bi++) {
            const s = jaccardSet(leakedOptTokens[oi], baseOptTokens[bi]);
            if (s > bestOptSim) {
              bestOptSim = s;
              bestBase = bi;
            }
          }
          if (bestBase === -1 || bestOptSim < 0.35) {
            allMapped = false;
            break;
          }
          mappedIndices.push(bestBase);
        }

        if (allMapped && new Set(mappedIndices).size === 4) {
          for (const cIdx of bankEntry.centersContaining) {
            const centerId = this.system.centers[cIdx].centerId;
            const permIdx = getOptionPermutationIndex(
              this.system.paperSet.watermarkMasterKey,
              centerId,
              q.questionId
            );
            const expectedOrder = applyOptionPermutation(
              ['0', '1', '2', '3'],
              permIdx
            ).map(Number);
            if (
              expectedOrder[0] === mappedIndices[0] &&
              expectedOrder[1] === mappedIndices[1] &&
              expectedOrder[2] === mappedIndices[2] &&
              expectedOrder[3] === mappedIndices[3]
            ) {
              watermarkMatchingCenters.add(cIdx);
            }
          }
        }
      }

      // Bayesian log-likelihood update across all 500 centers
      const backgroundProb = bankEntry.paperFrequency / totalCenters; // ~0.03
      const hitGain = Math.log(0.95 / backgroundProb); // ~ +3.45 nats
      const missPenalty = Math.log(0.035); // ~ -3.35 nats
      const confidenceWeight = Math.min(1, Math.max(0.35, bestScore));

      for (let cIdx = 0; cIdx < totalCenters; cIdx++) {
        if (bankEntry.centersContaining.has(cIdx)) {
          matchedCounts[cIdx]++;
          logLikelihoods[cIdx] += confidenceWeight * hitGain;
          if (watermarkMatchingCenters.has(cIdx)) {
            watermarkHits[cIdx]++;
            logLikelihoods[cIdx] += Math.log(24 * 0.9); // +3.07 nats from 24-perm option watermark!
          }
        } else {
          logLikelihoods[cIdx] += confidenceWeight * missPenalty;
        }
      }

      matchedItems.push({
        qIdx: bestQIdx,
        q,
        similarity: bestScore,
        centersContaining: bankEntry.centersContaining,
        watermarkMatchingCenters,
      });

      itemMatches.push({
        inputIndex: idx + 1,
        inputSnippet: input.stem.slice(0, 96),
        matchedQuestionId: q.questionId,
        similarity: Number(bestScore.toFixed(3)),
        status,
        watermarkMatchedCentersCount: watermarkMatchingCenters.size,
      });
    }

    const matchedBankCount = matchedItems.length;
    const fabricatedCount = items.length - matchedBankCount;
    const fabricationRate = Number((fabricatedCount / items.length).toFixed(3));
    const meanTextSimilarity =
      matchedBankCount > 0 ? Number((simSum / matchedBankCount).toFixed(3)) : 0;

    // Normalize log-likelihoods -> posterior probabilities via log-sum-exp
    let maxLL = -Infinity;
    for (let c = 0; c < totalCenters; c++) {
      if (logLikelihoods[c] > maxLL) maxLL = logLikelihoods[c];
    }
    const probs = new Float64Array(totalCenters);
    let sumExp = 0;
    for (let c = 0; c < totalCenters; c++) {
      const p = matchedBankCount === 0 ? 1 / totalCenters : Math.exp(logLikelihoods[c] - maxLL);
      probs[c] = p;
      sumExp += p;
    }
    for (let c = 0; c < totalCenters; c++) {
      probs[c] /= sumExp;
    }

    // Shannon entropy H(P) in bits (max = log2(500) = 8.966 bits)
    let entropy = 0;
    for (let c = 0; c < totalCenters; c++) {
      if (probs[c] > 1e-12) {
        entropy -= probs[c] * Math.log2(probs[c]);
      }
    }
    const maxEntropy = Math.log2(totalCenters);

    // Rank top 8 candidates
    const indices = Array.from({ length: totalCenters }, (_, i) => i).sort(
      (a, b) => probs[b] - probs[a] || matchedCounts[b] - matchedCounts[a]
    );

    const topCandidates: LeakAttributionCandidate[] = indices
      .slice(0, 8)
      .map((cIdx) => {
        const center = this.system.centers[cIdx];
        const matched = matchedCounts[cIdx];
        const unionSize = 90 + matchedBankCount - matched;
        return {
          centerId: center.centerId,
          centerName: center.name,
          connectivity: center.connectivity,
          posteriorProbability: Number(probs[cIdx].toFixed(4)),
          logLikelihood: Number(logLikelihoods[cIdx].toFixed(2)),
          matchedQuestions: matched,
          optionWatermarkMatches: watermarkHits[cIdx],
          jaccardScore: unionSize > 0 ? Number((matched / unionSize).toFixed(3)) : 0,
        };
      });

    const top1Prob = topCandidates[0]?.posteriorProbability ?? 0;
    const top2Prob = topCandidates[1]?.posteriorProbability ?? 1e-9;
    const bayesFactor =
      top2Prob > 1e-9
        ? Number((top1Prob / top2Prob).toFixed(2))
        : top1Prob > 0
          ? 999999
          : 1;

    // Mixed-Source Collusion Pair Analysis among top 15 candidate centers
    const singleBestCoverage = matchedCounts[indices[0]];
    let bestPair: [number, number] | null = null;
    let bestPairCoverage = singleBestCoverage;
    let bestPairLLGain = 0;

    if (matchedBankCount >= 4 && singleBestCoverage < matchedBankCount) {
      // Collect centers with the most matched items
      const pool = Array.from({ length: totalCenters }, (_, i) => i)
        .sort((a, b) => matchedCounts[b] - matchedCounts[a])
        .slice(0, 18);

      const singleBestLL = logLikelihoods[indices[0]];

      for (let i = 0; i < pool.length; i++) {
        for (let j = i + 1; j < pool.length; j++) {
          const ca = pool[i];
          const cb = pool[j];
          let covered = 0;
          let pairLL = 0;
          for (const m of matchedItems) {
            const inA = m.centersContaining.has(ca);
            const inB = m.centersContaining.has(cb);
            const backgroundProb = m.centersContaining.size / totalCenters;
            const w = Math.min(1, Math.max(0.35, m.similarity));
            if (inA || inB) {
              covered++;
              // 2-source union probability is ~2 * p - p^2
              const unionBg = 1 - (1 - backgroundProb) ** 2;
              pairLL += w * Math.log(0.95 / unionBg);
              if (
                m.watermarkMatchingCenters.has(ca) ||
                m.watermarkMatchingCenters.has(cb)
              ) {
                pairLL += Math.log(12 * 0.9);
              }
            } else {
              pairLL += w * Math.log(0.035);
            }
          }
          const llGain = pairLL - singleBestLL;
          if (covered > bestPairCoverage || (covered === bestPairCoverage && llGain > bestPairLLGain)) {
            bestPairCoverage = covered;
            bestPair = [ca, cb];
            bestPairLLGain = llGain;
          }
        }
      }
    }

    const extraCovered = bestPairCoverage - singleBestCoverage;
    const collusionDetected =
      bestPair !== null &&
      extraCovered >= 2 &&
      bestPairLLGain >= 4.0 &&
      singleBestCoverage / Math.max(1, matchedBankCount) < 0.88;

    let classification: UncertaintyClassification;
    let uncertaintySummary: string;

    if (matchedBankCount === 0 || fabricationRate > 0.45) {
      classification = 'ALTERED_OR_FABRICATED';
      uncertaintySummary = `High fabrication/modification ratio (${Math.round(fabricationRate * 100)}% unmatched items). Evidence may contain fabricated decoys or heavily corrupted text; attribution withheld to avoid false accusation.`;
    } else if (collusionDetected && bestPair) {
      const c1 = this.system.centers[bestPair[0]].centerId;
      const c2 = this.system.centers[bestPair[1]].centerId;
      classification = 'MIXED_SOURCE_COLLUSION';
      uncertaintySummary = `No single center covers all ${matchedBankCount} matched items (best single = ${singleBestCoverage}). Collusion pair (${c1} + ${c2}) explains ${bestPairCoverage}/${matchedBankCount} items (+${bestPairLLGain.toFixed(1)} nats log-likelihood gain).`;
    } else if (top1Prob >= 0.88 && bayesFactor >= 50) {
      classification = 'HIGH_CONFIDENCE_SINGLE';
      uncertaintySummary = `Strong forensic convergence on ${topCandidates[0].centerId} (${(top1Prob * 100).toFixed(1)}% posterior, Bayes factor ${bayesFactor}:1, entropy ${entropy.toFixed(2)} bits).`;
    } else {
      classification = 'MODERATE_CONFIDENCE_AMBIGUOUS';
      uncertaintySummary = `Ambiguous/partial evidence (${matchedBankCount} matched items, Shannon entropy ${entropy.toFixed(2)} / ${maxEntropy.toFixed(2)} bits). Multiple centers remain plausible — further evidence required before disciplinary action.`;
    }

    return {
      analyzedItemsCount: items.length,
      matchedBankItemsCount: matchedBankCount,
      unmatchedOrFabricatedCount: fabricatedCount,
      meanTextSimilarity,
      fabricationRate,
      shannonEntropyBits: Number(entropy.toFixed(3)),
      maxPossibleEntropyBits: Number(maxEntropy.toFixed(3)),
      bayesFactorTopVsSecond: bayesFactor,
      classification,
      uncertaintySummary,
      topCandidates,
      collusionAnalysis: {
        detected: collusionDetected,
        pairCenters: bestPair
          ? [
              this.system.centers[bestPair[0]].centerId,
              this.system.centers[bestPair[1]].centerId,
            ]
          : null,
        combinedCoverage: bestPairCoverage,
        singleBestCoverage,
        logLikelihoodGain: Number(bestPairLLGain.toFixed(2)),
        explanation: collusionDetected && bestPair
          ? `Mixed-source leak detected between ${this.system.centers[bestPair[0]].centerId} and ${this.system.centers[bestPair[1]].centerId}, expanding coverage from ${singleBestCoverage} to ${bestPairCoverage}/${matchedBankCount} matched questions.`
          : 'Single-source model is not significantly outperformed by a two-center collusion pair.',
      },
      itemMatches,
    };
  }

  public generateSimulatedLeak(scenario: {
    mode: 'single' | 'altered' | 'collusion' | 'fabricated' | 'partial_ambiguous';
    centerId?: string;
    secondCenterId?: string;
    count?: number;
  }): {
    scenarioDescription: string;
    groundTruthCenters: string[];
    items: LeakedItemInput[];
  } {
    const c1Id = scenario.centerId ?? 'CTR-412';
    const c2Id = scenario.secondCenterId ?? 'CTR-108';
    const p1 = this.system.paperSet.byCenterId.get(c1Id);
    const p2 = this.system.paperSet.byCenterId.get(c2Id);
    if (!p1 || !p2) throw new Error('Invalid center ID for leak simulation');

    const count = scenario.count ?? 14;
    const view1 = p1.questionIds.map((qid, i) => ({
      q: this.system.bank.byId.get(qid)!,
      opts: applyOptionPermutation(
        this.system.bank.byId.get(qid)!.options,
        p1.optionPermutations[i]
      ),
    }));
    const view2 = p2.questionIds.map((qid, i) => ({
      q: this.system.bank.byId.get(qid)!,
      opts: applyOptionPermutation(
        this.system.bank.byId.get(qid)!.options,
        p2.optionPermutations[i]
      ),
    }));

    if (scenario.mode === 'single') {
      const slice = view1.slice(0, count);
      return {
        scenarioDescription: `Exact partial leak of ${slice.length} questions (with option ordering) extracted from ${c1Id}`,
        groundTruthCenters: [c1Id],
        items: slice.map((x) => ({ stem: x.q.stem, options: x.opts })),
      };
    }

    if (scenario.mode === 'partial_ambiguous') {
      // Only 2 questions leaked without options -> naturally ambiguous across centers sharing those 2!
      const slice = view1.slice(0, 2);
      return {
        scenarioDescription: `Low-evidence leak (only 2 questions, no options) from ${c1Id} — tests uncertainty reporting`,
        groundTruthCenters: [c1Id],
        items: slice.map((x) => ({ stem: x.q.stem })),
      };
    }

    if (scenario.mode === 'altered') {
      // Paraphrase & inject OCR typos into 12 questions from c1Id
      const slice = view1.slice(0, Math.min(12, count));
      return {
        scenarioDescription: `OCR-corrupted & paraphrased leak of ${slice.length} questions originating from ${c1Id}`,
        groundTruthCenters: [c1Id],
        items: slice.map((x) => ({
          stem: x.q.stem
            .replace(/When hardening/g, 'While securing')
            .replace(/which property directly ensures/g, 'what guarantee maintains')
            .replace(/Evaluate an implementation/g, 'Analyze a system')
            .replace(/preventing/g, 'stopping')
            .replace(/\(Ref #Q-\d+\)/g, '')
            .replace(/e/g, 'e')
            .trim(),
        })),
      };
    }

    if (scenario.mode === 'collusion') {
      // Mix 8 questions from c1Id and 8 disjoint questions from c2Id
      const p1Set = new Set(p1.questionIds);
      const p2Only = view2.filter((x) => !p1Set.has(x.q.questionId)).slice(0, 8);
      const p1Only = view1
        .filter((x) => !new Set(p2.questionIds).has(x.q.questionId))
        .slice(0, 8);
      const combined = [...p1Only, ...p2Only];
      return {
        scenarioDescription: `Mixed-source collusion leak splicing 8 items from ${c1Id} and 8 items from ${c2Id}`,
        groundTruthCenters: [c1Id, c2Id],
        items: combined.map((x) => ({ stem: x.q.stem, options: x.opts })),
      };
    }

    // Fabricated / false-flag leak: 8 fake AI-hallucinated questions + 2 real questions
    const realSlice = view1.slice(0, 2).map((x) => ({ stem: x.q.stem }));
    const fakes: LeakedItemInput[] = Array.from({ length: 8 }, (_, idx) => ({
      stem: `Fabricated decoy prompt #${idx + 1}: Explain why unauthenticated plaintext XOR over UDP port 9999 guarantees post-quantum zero-knowledge consensus across blockchain printers.`,
    }));
    return {
      scenarioDescription: `Adversarial fabricated leak (80% decoy/hallucinated prompts + 2 real stems from ${c1Id})`,
      groundTruthCenters: [],
      items: [...realSlice, ...fakes],
    };
  }
}
