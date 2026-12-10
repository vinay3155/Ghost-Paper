import type { AesGcmCiphertext, MerkleProofStep, ShamirShare } from '../crypto/primitives.ts';

export const FIXED_CONDITIONS = {
  TOTAL_CENTERS: 500,
  OFFLINE_PERCENT: 20,
  OFFLINE_CENTERS: 100, // 20% of 500
  ONLINE_CENTERS: 400,
  TOTAL_QUESTIONS: 3000,
  TOTAL_TOPICS: 10,
  QUESTIONS_PER_TOPIC_BANK: 300,
  TOTAL_SETTERS: 40,
  ITEMS_PER_SETTER: 75,
  QUESTIONS_PER_PAPER: 90,
  QUESTIONS_PER_TOPIC_PAPER: 9,
  MARKS_PER_QUESTION: 1,
  MAX_QUESTIONS_PER_SETTER_PAPER: 6,
  TOTAL_TRUSTEES: 5,
  TRUSTEE_THRESHOLD: 3,
  MAX_OFFLINE_PAYLOAD_BYTES: 200,
} as const;

export const TOPICS = [
  'Applied Cryptography',
  'Network Security',
  'Operating Systems',
  'Algorithms & Complexity',
  'Database Internals',
  'Distributed Systems',
  'Web & API Security',
  'Computer Architecture',
  'Data Structures',
  'Software Engineering',
] as const;

export type TopicName = string;
export type DifficultyTier = 'Easy' | 'Medium' | 'Hard';

export interface QuestionSetter {
  setterId: string;
  name: string;
  institution: string;
  ed25519PublicKeyPem: string;
  ed25519PrivateKeyPem: string;
  fingerprint: string;
  itemCount: number;
}

export interface QuestionItem {
  questionId: string; // e.g., Q-0001
  topicIndex: number;
  topic: TopicName;
  setterId: string;
  difficulty: number; // 0.20 .. 0.90
  tier: DifficultyTier;
  marks: 1;
  stem: string;
  options: [string, string, string, string];
  correctIndex: number;
  contentHash: string;
  setterSignatureHex: string;
}

export interface PaperQuestionView {
  order: number;
  questionId: string;
  topic: TopicName;
  setterId: string;
  difficulty: number;
  tier: DifficultyTier;
  marks: 1;
  stem: string;
  options: [string, string, string, string];
  permutationIndex: number; // 0..23 option watermark index
}

export interface ExamPaper {
  paperId: string;
  centerId: string;
  questionIds: string[];
  questionIndices: number[];
  topicCounts: Record<string, number>;
  setterCounts: Record<string, number>;
  maxSetterExposure: number;
  totalDifficulty: number;
  meanDifficulty: number;
  optionPermutations: number[]; // 90 integers in 0..23
  paperHash: string;
}

export type CenterConnectivity = 'online' | 'offline';
export type CredentialStatus = 'valid' | 'revoked';

export interface ExamCenter {
  index: number; // 0..499
  centerId: string; // CTR-001 .. CTR-500
  name: string;
  region: string;
  connectivity: CenterConnectivity;
  credentialStatus: CredentialStatus;
  x25519PublicKeyPem: string;
  x25519PrivateKeyPem: string;
  ed25519PublicKeyPem: string;
  ed25519PrivateKeyPem: string;
  keyFingerprint: string;
  decryptedAt?: string;
  decryptedVia?: 'online' | 'offline-beacon';
}

export interface PreStagedCenterBundle {
  centerId: string;
  centerIndex: number;
  paperId: string;
  paperHash: string;
  assignmentLeafHash: string;
  merkleProof: MerkleProofStep[];
  assignmentMerkleRoot: string;
  authorityEphemeralPubKeyPem: string;
  wrappedPaperKey: AesGcmCiphertext;
  encryptedPaper: AesGcmCiphertext;
  tamperedPaperIdOverride?: string;
}

export interface ReleaseTrustee {
  index: number; // 0..4
  trusteeId: string; // TST-01 .. TST-05
  name: string;
  role: string;
  schnorrPubKeyCompressedHex: string;
  schnorrSecretKeyHex: string;
  x25519PublicKeyPem: string;
  x25519PrivateKeyPem: string;
  encryptedShamirShare: AesGcmCiphertext;
  approved: boolean;
  approvedAt?: string;
  decryptedShare?: ShamirShare;
}

export interface OfflineReleasePayload {
  rawByteLength: number;
  base64ByteLength: number;
  base64Payload: string;
  hexPayload: string;
  version: number;
  examEpochId: number;
  validFrom: number;
  validUntil: number;
  trusteeMask: number;
  approvedTrustees: string[];
  releaseKeyHex: string;
  quorumSignatureHex: string;
  rootChecksumHex: string;
  qrDataUrl?: string;
}

export interface AuditLogEntry {
  seq: number;
  timestamp: string;
  eventType: string;
  actor: string;
  summary: string;
  payloadHash: string;
  prevHash: string;
  entryHash: string;
  signatureHex: string;
}

export interface LeakAttributionCandidate {
  centerId: string;
  centerName: string;
  connectivity: CenterConnectivity;
  posteriorProbability: number;
  logLikelihood: number;
  matchedQuestions: number;
  optionWatermarkMatches: number;
  jaccardScore: number;
}

export type UncertaintyClassification =
  | 'HIGH_CONFIDENCE_SINGLE'
  | 'MODERATE_CONFIDENCE_AMBIGUOUS'
  | 'MIXED_SOURCE_COLLUSION'
  | 'ALTERED_OR_FABRICATED';

export interface LeakAttributionReport {
  analyzedItemsCount: number;
  matchedBankItemsCount: number;
  unmatchedOrFabricatedCount: number;
  meanTextSimilarity: number;
  fabricationRate: number;
  shannonEntropyBits: number;
  maxPossibleEntropyBits: number;
  bayesFactorTopVsSecond: number;
  classification: UncertaintyClassification;
  uncertaintySummary: string;
  topCandidates: LeakAttributionCandidate[];
  collusionAnalysis: {
    detected: boolean;
    pairCenters: [string, string] | null;
    combinedCoverage: number;
    singleBestCoverage: number;
    logLikelihoodGain: number;
    explanation: string;
  };
  itemMatches: Array<{
    inputIndex: number;
    inputSnippet: string;
    matchedQuestionId: string | null;
    similarity: number;
    status: 'exact' | 'altered' | 'fabricated';
    watermarkMatchedCentersCount: number;
  }>;
}
