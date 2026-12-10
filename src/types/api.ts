export interface CustomExamDocument {
  title: string;
  senderNote: string;
  sentAt: string;
}

export interface OverviewData {
  examEpochId: number;
  customDocument: CustomExamDocument;
  syllabusSource: string;
  fixedConditions: {
    TOTAL_CENTERS: number;
    OFFLINE_PERCENT: number;
    OFFLINE_CENTERS: number;
    ONLINE_CENTERS: number;
    TOTAL_QUESTIONS: number;
    TOTAL_TOPICS: number;
    QUESTIONS_PER_TOPIC_BANK: number;
    TOTAL_SETTERS: number;
    ITEMS_PER_SETTER: number;
    QUESTIONS_PER_PAPER: number;
    QUESTIONS_PER_TOPIC_PAPER: number;
    MARKS_PER_QUESTION: number;
    MAX_QUESTIONS_PER_SETTER_PAPER: number;
    TOTAL_TRUSTEES: number;
    TRUSTEE_THRESHOLD: number;
    MAX_OFFLINE_PAYLOAD_BYTES: number;
  };
  topics: string[];
  stats: {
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
  };
  centersSummary: {
    total: number;
    online: number;
    offline: number;
    decrypted: number;
    offlineDecrypted: number;
    revoked: number;
    tampered: number;
  };
  merkle: {
    root: string;
    signatureHex: string;
    authorityFingerprint: string;
    treeHeight: number;
    leafCount: number;
  };
  timeLock: {
    seedPrefix: string;
    iterations: number;
    solved: boolean;
    result: {
      seedHex: string;
      iterations: number;
      outputHex: string;
      elapsedMs: number;
      checkpoints: Array<{ step: number; hashHex: string }>;
    } | null;
  };
  trustees: Array<{
    index: number;
    trusteeId: string;
    name: string;
    role: string;
    approved: boolean;
    approvedAt: string | null;
    schnorrPubKeyPrefix: string;
    shareIndex: number;
    sharePreviewHex: string;
  }>;
  approvedTrusteeCount: number;
  passkeyReadyForReceiver: boolean;
  passkeyByteLength: number | null;
  auditStatus: {
    valid: boolean;
    totalEntries: number;
    brokenAtSeq: number | null;
    reason: string | null;
  };
}

export interface SenderDashboardData {
  examEpochId: number;
  customDocument: CustomExamDocument;
  syllabusSource: string;
  syllabusText: string;
  topics: string[];
  sampleQuestions: Array<{
    questionId: string;
    topic: string;
    difficulty: number;
    tier: string;
    stem: string;
    options: [string, string, string, string];
  }>;
  stats: OverviewData['stats'];
  totalCenters: number;
  onlineCenters: number;
  offlineCenters: number;
  encryptedPreviewHex: string;
  merkleRoot: string;
  approvedCount: number;
  threshold: number;
  quorumReached: boolean;
}

export interface SenderQuestionBankResponse {
  totalBankQuestions: number;
  totalFiltered: number;
  page: number;
  limit: number;
  totalPages: number;
  topics: string[];
  questions: Array<{
    questionId: string;
    topic: string;
    setterId: string;
    difficulty: number;
    tier: string;
    stem: string;
    options: [string, string, string, string];
    correctIndex: number;
  }>;
}

export interface TrusteeDashboardData {
  examEpochId: number;
  documentTitle: string;
  sentAt: string;
  syllabusSource: string;
  totalCenters: number;
  approvedCount: number;
  threshold: number;
  quorumReached: boolean;
  trustees: Array<{
    trusteeId: string;
    name: string;
    role: string;
    approved: boolean;
    approvedAt: string | null;
  }>;
}

export interface ReceiverDashboardData {
  centerId: string;
  centerName: string;
  region: string;
  connectivity: 'online' | 'offline';
  credentialStatus: 'valid' | 'revoked';
  paperId: string;
  documentTitle: string;
  sentAt: string;
  decryptedAt: string | null;
  approvedCount: number;
  threshold: number;
  quorumReached: boolean;
  passkeyAvailable: boolean;
  passkey: {
    base64Payload: string;
    base64ByteLength: number;
    rawByteLength: number;
    qrDataUrl?: string;
  } | null;
}

export interface GridTile {
  centerId: string;
  connectivity: 'online' | 'offline';
  credentialStatus: 'valid' | 'revoked';
  decrypted: boolean;
  tampered: boolean;
  meanDifficulty: number;
}

export interface CenterListItem {
  index: number;
  centerId: string;
  name: string;
  region: string;
  connectivity: 'online' | 'offline';
  credentialStatus: 'valid' | 'revoked';
  keyFingerprint: string;
  decryptedAt: string | null;
  decryptedVia: 'online' | 'offline-beacon' | null;
  tampered: boolean;
  paperId: string;
  meanDifficulty: number;
  maxSetterExposure: number;
  paperHashPrefix: string;
}

export interface CenterPaperDetail {
  center: {
    centerId: string;
    name: string;
    region: string;
    connectivity: 'online' | 'offline';
    credentialStatus: 'valid' | 'revoked';
    keyFingerprint: string;
    decryptedAt: string | null;
  };
  paper: {
    paperId: string;
    questionCount: number;
    totalMarks: number;
    totalDifficulty: number;
    meanDifficulty: number;
    maxSetterExposure: number;
    topicCounts: Record<string, number>;
    setterCounts: Record<string, number>;
    paperHash: string;
  };
  sealedCapsule: {
    assignmentLeafHash: string;
    assignmentMerkleRoot: string;
    merkleProof: Array<{ position: 'left' | 'right'; hash: string }>;
    ivHex: string;
    authTagHex: string;
    ciphertextPreviewHex: string;
    ciphertextBytes: number;
  };
  integrity: IntegrityCheckResult;
}

export interface IntegrityCheckResult {
  centerId: string;
  authentic: boolean;
  committedPaperId: string;
  currentRecordPaperId: string;
  recomputedLeafHash: string;
  expectedLeafHash: string;
  merkleProofValid: boolean;
  rootSignatureValid: boolean;
  reason: string;
}

export interface DecryptionResult {
  success: boolean;
  centerId: string;
  errorReason?: string;
  trace: Array<{ step: string; passed: boolean; detail: string }>;
  customDocument?: CustomExamDocument;
  paperMeta?: {
    paperId: string;
    paperHash: string;
    meanDifficulty: number;
    maxSetterExposure: number;
    questionCount: number;
  };
  questions?: Array<{
    order: number;
    questionId: string;
    topic: string;
    setterId: string;
    difficulty: number;
    tier: string;
    marks: number;
    stem: string;
    options: [string, string, string, string];
    permutationIndex: number;
  }>;
}

export interface AuditEntry {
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

export interface ForensicsReport {
  analyzedItemsCount: number;
  matchedBankItemsCount: number;
  unmatchedOrFabricatedCount: number;
  meanTextSimilarity: number;
  fabricationRate: number;
  shannonEntropyBits: number;
  maxPossibleEntropyBits: number;
  bayesFactorTopVsSecond: number;
  classification:
    | 'HIGH_CONFIDENCE_SINGLE'
    | 'MODERATE_CONFIDENCE_AMBIGUOUS'
    | 'MIXED_SOURCE_COLLUSION'
    | 'ALTERED_OR_FABRICATED';
  uncertaintySummary: string;
  topCandidates: Array<{
    centerId: string;
    centerName: string;
    connectivity: 'online' | 'offline';
    posteriorProbability: number;
    logLikelihood: number;
    matchedQuestions: number;
    optionWatermarkMatches: number;
    jaccardScore: number;
  }>;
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
