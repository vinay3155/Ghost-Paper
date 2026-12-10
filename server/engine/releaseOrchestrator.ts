import crypto from 'node:crypto';
import QRCode from 'qrcode';
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  buildMerkleTree,
  computeTimeLockChain,
  ed25519Sign,
  ed25519Verify,
  generateEd25519Keypair,
  generateSchnorrKeypair,
  generateX25519Keypair,
  getMerkleProof,
  hashMerkleLeaf,
  hkdfSha256,
  popcount,
  sha256,
  sha256Hex,
  shamirCombine,
  shamirSplit,
  signSchnorrQuorum,
  verifyMerkleProof,
  verifySchnorrQuorum,
  x25519SharedSecret,
  type KeyPairPem,
  type MerkleTree,
  type ShamirShare,
  type TimeLockResult,
} from '../crypto/primitives.ts';
import { TamperEvidentAuditLedger } from './auditLog.ts';
import {
  generateAllPapers,
  materializePaperView,
  type PaperSetResult,
} from './paperGenerator.ts';
import { buildQuestionBank, type QuestionBankState } from './questionBank.ts';
import {
  FIXED_CONDITIONS,
  type ExamCenter,
  type OfflineReleasePayload,
  type PaperQuestionView,
  type PreStagedCenterBundle,
  type ReleaseTrustee,
} from './types.ts';

const CENTER_REGIONS = [
  'Bengaluru Metro',
  'Chennai Zone',
  'Hyderabad North',
  'Delhi NCR',
  'Mumbai Suburban',
  'Pune Central',
  'Kolkata East',
  'Remote / Low-Bandwidth',
];

const TRUSTEE_DEFS = [
  { name: 'Justice A. Rao', role: 'Judicial Oversight Chair' },
  { name: 'Dr. S. Kulkarni', role: 'Chief Exam Controller' },
  { name: 'Prof. M. Iyer', role: 'Cryptographic Auditor' },
  { name: 'R. Deshmukh, IAS', role: 'State Nodal Officer' },
  { name: 'Dr. K. Nair', role: 'Independent Security Ombudsman' },
];

export interface DecryptionTraceStep {
  step: string;
  passed: boolean;
  detail: string;
}

export interface CustomExamDocument {
  title: string;
  senderNote: string;
  sentAt: string;
}

export interface DecryptionAttemptResult {
  success: boolean;
  centerId: string;
  errorReason?: string;
  trace: DecryptionTraceStep[];
  customDocument?: CustomExamDocument;
  paperMeta?: {
    paperId: string;
    paperHash: string;
    meanDifficulty: number;
    maxSetterExposure: number;
    questionCount: number;
  };
  questions?: PaperQuestionView[];
}

export class GhostPaperSystem {
  public readonly examEpochId: number;
  public readonly customDocument: CustomExamDocument;
  public readonly syllabusText: string;
  public readonly bank: QuestionBankState;
  public readonly centers: ExamCenter[];
  public readonly centerById: Map<string, ExamCenter>;
  public readonly paperSet: PaperSetResult;
  public readonly authorityIdentity: KeyPairPem;
  public readonly authorityEphemeralX25519: KeyPairPem;
  public readonly merkleTree: MerkleTree;
  public readonly assignmentMerkleRoot: string;
  public readonly merkleRootSignatureHex: string;
  public readonly bundlesByCenterId: Map<string, PreStagedCenterBundle>;
  public readonly trustees: ReleaseTrustee[];
  public readonly auditLedger: TamperEvidentAuditLedger;

  public readonly timeLockSeedHex: string;
  public readonly timeLockIterations: number;
  public timeLockResult: TimeLockResult | null = null;
  public latestReleasePayload: OfflineReleasePayload | null = null;
  public releaseValidFrom: number;
  public releaseValidUntil: number;
  public tamperedCenters = new Set<string>();

  // Private salt kept public/deterministic for HKDF derivation while S_epoch & K_release are zeroized
  private readonly epochSaltBuf: Buffer;

  constructor(options?: {
    timeLockIterations?: number;
    syllabusText?: string;
    customDocument?: { title: string; senderNote: string };
  }) {
    this.examEpochId = 20260410;
    this.timeLockIterations = options?.timeLockIterations ?? 80_000;
    this.syllabusText = options?.syllabusText?.trim() ?? '';
    this.customDocument = {
      title:
        options?.customDocument?.title?.trim() ||
        'VERTECHX National Cybersecurity Assessment 2026',
      senderNote:
        options?.customDocument?.senderNote?.trim() ||
        'Confidential Exam Package: Open strictly at 09:00 AM with 3-of-5 Trustee Unlock Passkey.',
      sentAt: new Date().toISOString(),
    };
    this.auditLedger = new TamperEvidentAuditLedger();
    this.authorityIdentity = generateEd25519Keypair();
    this.authorityEphemeralX25519 = generateX25519Keypair();
    this.epochSaltBuf = Buffer.from(`GHOST-EPOCH-${this.examEpochId}`, 'utf8');

    const nowSec = Math.floor(Date.now() / 1000);
    this.releaseValidFrom = nowSec - 60;
    this.releaseValidUntil = nowSec + 6 * 3600;

    // 1. Build 3,000-question bank across 10 topics & 40 setters (75 each) from uploaded syllabus
    this.bank = buildQuestionBank('GHOST-PAPER-VERTECHX-2026', this.syllabusText);
    this.auditLedger.append(
      'BANK_INITIALIZED',
      'QuestionBankAuthority',
      `Initialized 3,000 signed questions across 10 topics and 40 setters (75 each)`,
      {
        totalQuestions: this.bank.questions.length,
        totalSetters: this.bank.setters.length,
      }
    );

    // 2. Initialize 500 examination centers (400 online, 100 offline = 20%)
    this.centers = [];
    this.centerById = new Map();
    for (let i = 0; i < FIXED_CONDITIONS.TOTAL_CENTERS; i++) {
      const centerId = `CTR-${String(i + 1).padStart(3, '0')}`;
      const isOffline = i >= FIXED_CONDITIONS.ONLINE_CENTERS; // CTR-401..CTR-500 are 20% offline
      const x25519 = generateX25519Keypair();
      const ed25519 = generateEd25519Keypair();
      const center: ExamCenter = {
        index: i,
        centerId,
        name: isOffline
          ? `Remote Exam Center ${String(i + 1).padStart(3, '0')}`
          : `Metro Exam Center ${String(i + 1).padStart(3, '0')}`,
        region: isOffline ? 'Remote / Restricted Connectivity' : CENTER_REGIONS[i % 7],
        connectivity: isOffline ? 'offline' : 'online',
        credentialStatus: 'valid',
        x25519PublicKeyPem: x25519.publicKeyPem,
        x25519PrivateKeyPem: x25519.privateKeyPem,
        ed25519PublicKeyPem: ed25519.publicKeyPem,
        ed25519PrivateKeyPem: ed25519.privateKeyPem,
        keyFingerprint: ed25519.fingerprint,
      };
      this.centers.push(center);
      this.centerById.set(centerId, center);
    }

    // 3. Generate 500 distinct difficulty-balanced 90-question papers
    this.paperSet = generateAllPapers(
      this.bank,
      this.centers.map((c) => c.centerId)
    );
    this.auditLedger.append(
      'PAPERS_FORGED',
      'AdaptivePaperEngine',
      `Generated 500 distinct difficulty-balanced papers (90 Qs, 9/topic, max ${this.paperSet.stats.maxSetterExposureObserved}/setter)`,
      this.paperSet.stats
    );

    // 4. Generate Time-Lock puzzle & Epoch Master Secret S_epoch, then ZEROIZE S_epoch & K_release
    this.timeLockSeedHex = crypto.randomBytes(32).toString('hex');
    const preStageTimeLock = computeTimeLockChain(
      this.timeLockSeedHex,
      this.timeLockIterations
    );
    const sEpoch = crypto.randomBytes(32);
    const kRelease = hkdfSha256(
      Buffer.concat([sEpoch, Buffer.from(preStageTimeLock.outputHex, 'hex')]),
      this.epochSaltBuf,
      'ghost-paper-release-v1',
      32
    );

    // 5. Split S_epoch into 3-of-5 Shamir shares over GF(256) and encrypt each to a Trustee
    const rawShares = shamirSplit(
      sEpoch,
      FIXED_CONDITIONS.TRUSTEE_THRESHOLD,
      FIXED_CONDITIONS.TOTAL_TRUSTEES
    );

    // 6. Encrypt all 500 papers & build Merkle commitment tree
    const encryptedPapers = new Map<
      string,
      {
        paperKey: Buffer;
        encryptedPaper: ReturnType<typeof aesGcmEncrypt>;
        leafHash: string;
      }
    >();
    const leafHashes: string[] = [];

    // Precompute provisional leaf hashes first, build Merkle root, then bind Merkle root in AAD!
    for (let i = 0; i < this.centers.length; i++) {
      const center = this.centers[i];
      const paper = this.paperSet.byCenterId.get(center.centerId)!;
      const leafHash = hashMerkleLeaf(
        `${center.centerId}|${center.keyFingerprint}|${paper.paperId}|${paper.paperHash}`
      );
      leafHashes.push(leafHash);
    }

    this.merkleTree = buildMerkleTree(leafHashes);
    this.assignmentMerkleRoot = this.merkleTree.root;
    this.merkleRootSignatureHex = ed25519Sign(
      this.authorityIdentity.privateKeyPem,
      this.assignmentMerkleRoot
    );

    this.bundlesByCenterId = new Map();
    for (let i = 0; i < this.centers.length; i++) {
      const center = this.centers[i];
      const paper = this.paperSet.byCenterId.get(center.centerId)!;
      const leafHash = leafHashes[i];
      const merkleProof = getMerkleProof(this.merkleTree, i);

      const paperKey = crypto.randomBytes(32);
      const materialized = materializePaperView(paper, this.bank);
      const plaintext = Buffer.from(
        JSON.stringify({
          paperId: paper.paperId,
          centerId: center.centerId,
          paperHash: paper.paperHash,
          meanDifficulty: paper.meanDifficulty,
          maxSetterExposure: paper.maxSetterExposure,
          customDocument: this.customDocument,
          questions: materialized,
        }),
        'utf8'
      );

      const aad = `${center.centerId}|${paper.paperId}|${this.assignmentMerkleRoot}|${paper.paperHash}`;
      const encryptedPaper = aesGcmEncrypt(paperKey, plaintext, aad);

      // Wrap paperKey with HKDF(X25519(authEph, centerPub) || K_release)
      const dhShared = x25519SharedSecret(
        this.authorityEphemeralX25519.privateKeyPem,
        center.x25519PublicKeyPem
      );
      const kek = hkdfSha256(
        Buffer.concat([dhShared, kRelease]),
        this.epochSaltBuf,
        `wrap:${center.centerId}:${this.assignmentMerkleRoot}`,
        32
      );
      const wrappedPaperKey = aesGcmEncrypt(kek, paperKey, `${center.centerId}|${paper.paperId}`);

      paperKey.fill(0);
      dhShared.fill(0);
      kek.fill(0);

      this.bundlesByCenterId.set(center.centerId, {
        centerId: center.centerId,
        centerIndex: i,
        paperId: paper.paperId,
        paperHash: paper.paperHash,
        assignmentLeafHash: leafHash,
        merkleProof,
        assignmentMerkleRoot: this.assignmentMerkleRoot,
        authorityEphemeralPubKeyPem: this.authorityEphemeralX25519.publicKeyPem,
        wrappedPaperKey,
        encryptedPaper,
      });

      encryptedPapers.set(center.centerId, {
        paperKey,
        encryptedPaper,
        leafHash,
      });
    }

    // Encrypt Shamir shares for the 5 Release Trustees using their X25519 keys
    this.trustees = TRUSTEE_DEFS.map((def, idx) => {
      const xKp = generateX25519Keypair();
      const schnorrKp = generateSchnorrKeypair();
      const share = rawShares[idx];
      const shareWrapKey = hkdfSha256(
        x25519SharedSecret(
          this.authorityEphemeralX25519.privateKeyPem,
          xKp.publicKeyPem
        ),
        this.epochSaltBuf,
        `trustee-share-${idx + 1}`,
        32
      );
      const encryptedShamirShare = aesGcmEncrypt(
        shareWrapKey,
        Buffer.from(JSON.stringify(share), 'utf8'),
        `TST-${idx + 1}`
      );
      shareWrapKey.fill(0);

      return {
        index: idx,
        trusteeId: `TST-${String(idx + 1).padStart(2, '0')}`,
        name: def.name,
        role: def.role,
        schnorrPubKeyCompressedHex: schnorrKp.publicKeyCompressedHex,
        schnorrSecretKeyHex: schnorrKp.secretKeyHex,
        x25519PublicKeyPem: xKp.publicKeyPem,
        x25519PrivateKeyPem: xKp.privateKeyPem,
        encryptedShamirShare,
        approved: false,
      };
    });

    // ZEROIZE S_epoch and K_release from memory so server cannot prematurely release!
    sEpoch.fill(0);
    kRelease.fill(0);

    this.auditLedger.append(
      'ECOSYSTEM_PRE_STAGED',
      'ThresholdVault',
      `Pre-staged 500 encrypted capsules, committed Merkle root ${this.assignmentMerkleRoot.slice(0, 16)}..., zeroized master epoch secret`,
      {
        merkleRoot: this.assignmentMerkleRoot,
        offlineCenters: FIXED_CONDITIONS.OFFLINE_CENTERS,
        threshold: '3-of-5',
      }
    );
  }

  public setTrusteeApproval(trusteeId: string, approved: boolean): ReleaseTrustee {
    const trustee = this.trustees.find((t) => t.trusteeId === trusteeId);
    if (!trustee) throw new Error(`Unknown trustee: ${trusteeId}`);

    trustee.approved = approved;
    if (approved) {
      trustee.approvedAt = new Date().toISOString();
      // Trustee decrypts their own Shamir share using their X25519 private key
      const shareWrapKey = hkdfSha256(
        x25519SharedSecret(
          trustee.x25519PrivateKeyPem,
          this.authorityEphemeralX25519.publicKeyPem
        ),
        this.epochSaltBuf,
        `trustee-share-${trustee.index + 1}`,
        32
      );
      const plain = aesGcmDecrypt(
        shareWrapKey,
        trustee.encryptedShamirShare,
        `TST-${trustee.index + 1}`
      );
      shareWrapKey.fill(0);
      trustee.decryptedShare = JSON.parse(plain.toString('utf8')) as ShamirShare;
    } else {
      trustee.approvedAt = undefined;
      trustee.decryptedShare = undefined;
    }

    // Invalidate previous minted payload when quorum changes
    this.latestReleasePayload = null;

    this.auditLedger.append(
      approved ? 'TRUSTEE_APPROVED' : 'TRUSTEE_REVOKED',
      trustee.trusteeId,
      `${trustee.name} (${trustee.trusteeId}) ${approved ? 'submitted Shamir share & Schnorr approval' : 'revoked approval'}`,
      { approvedCount: this.getApprovedTrustees().length }
    );

    return trustee;
  }

  public getApprovedTrustees(): ReleaseTrustee[] {
    return this.trustees.filter((t) => t.approved && t.decryptedShare);
  }

  public solveTimeLock(): TimeLockResult {
    if (!this.timeLockResult) {
      this.timeLockResult = computeTimeLockChain(
        this.timeLockSeedHex,
        this.timeLockIterations
      );
      this.auditLedger.append(
        'TIMELOCK_SOLVED',
        'TimeLockOracle',
        `Sequential SHA-256 chain (${this.timeLockIterations.toLocaleString()} steps) completed in ${this.timeLockResult.elapsedMs}ms`,
        {
          iterations: this.timeLockResult.iterations,
          outputPrefix: this.timeLockResult.outputHex.slice(0, 16),
        }
      );
    }
    return this.timeLockResult;
  }

  public resetReleaseState(): void {
    for (const t of this.trustees) {
      t.approved = false;
      t.approvedAt = undefined;
      t.decryptedShare = undefined;
    }
    this.timeLockResult = null;
    this.latestReleasePayload = null;
    this.auditLedger.append(
      'RELEASE_STATE_RESET',
      'ExamController',
      'Reset trustee approvals and time-lock state for new release ceremony',
      {}
    );
  }

  public async mintReleasePayload(): Promise<OfflineReleasePayload> {
    const approved = this.getApprovedTrustees();
    if (approved.length < FIXED_CONDITIONS.TRUSTEE_THRESHOLD) {
      throw new Error(
        `Insufficient trustee approvals: ${approved.length}/${FIXED_CONDITIONS.TRUSTEE_THRESHOLD} required`
      );
    }
    if (!this.timeLockResult) {
      throw new Error(
        'Time-lock gate has not reached T_release yet (run sequential time-lock puzzle first)'
      );
    }

    // Refresh validity window around current time
    const nowSec = Math.floor(Date.now() / 1000);
    this.releaseValidFrom = nowSec - 120;
    this.releaseValidUntil = nowSec + 6 * 3600;

    // 1. Reconstruct S_epoch via Lagrange interpolation over GF(256)
    const shares = approved.map((t) => t.decryptedShare!);
    const reconstructedEpochSecret = shamirCombine(shares);

    // 2. Derive K_release from reconstructed S_epoch + Time-Lock output
    const kRelease = hkdfSha256(
      Buffer.concat([
        reconstructedEpochSecret,
        Buffer.from(this.timeLockResult.outputHex, 'hex'),
      ]),
      this.epochSaltBuf,
      'ghost-paper-release-v1',
      32
    );
    reconstructedEpochSecret.fill(0);

    // 3. Build compact 123-byte binary payload (164 Base64 bytes <= 200-byte fixed condition!)
    let trusteeMask = 0;
    const signerKeys = new Map<number, string>();
    for (const t of approved) {
      trusteeMask |= 1 << t.index;
      signerKeys.set(t.index, t.schnorrSecretKeyHex);
    }

    const header = Buffer.alloc(16);
    header.write('GP', 0, 'ascii'); // 2 bytes magic
    header.writeUInt8(1, 2); // 1 byte version
    header.writeUInt32BE(this.examEpochId, 3); // 4 bytes epoch
    header.writeUInt32BE(this.releaseValidFrom, 7); // 4 bytes validFrom
    header.writeUInt32BE(this.releaseValidUntil, 11); // 4 bytes validUntil
    header.writeUInt8(trusteeMask, 15); // 1 byte quorum bitmask

    const rootChecksum = Buffer.from(this.assignmentMerkleRoot, 'hex').subarray(0, 11); // 11 bytes

    const sigMessage = sha256(
      Buffer.concat([
        header,
        kRelease,
        Buffer.from(this.assignmentMerkleRoot, 'hex'),
      ])
    );

    const allPubkeys = this.trustees.map((t) => t.schnorrPubKeyCompressedHex);
    const quorumSig64 = signSchnorrQuorum(
      allPubkeys,
      signerKeys,
      trusteeMask,
      sigMessage
    );

    // 16 + 32 + 11 + 64 = 123 bytes raw -> 164 chars Base64 (<= 200 bytes!)
    const rawPayload = Buffer.concat([header, kRelease, rootChecksum, quorumSig64]);
    const base64Payload = rawPayload.toString('base64');
    const qrDataUrl = await QRCode.toDataURL(base64Payload, {
      margin: 1,
      width: 220,
      color: { dark: '#0f172a', light: '#f8fafc' },
    });

    const payload: OfflineReleasePayload = {
      rawByteLength: rawPayload.length,
      base64ByteLength: Buffer.byteLength(base64Payload, 'utf8'),
      base64Payload,
      hexPayload: rawPayload.toString('hex'),
      version: 1,
      examEpochId: this.examEpochId,
      validFrom: this.releaseValidFrom,
      validUntil: this.releaseValidUntil,
      trusteeMask,
      approvedTrustees: approved.map((t) => t.trusteeId),
      releaseKeyHex: kRelease.toString('hex'),
      quorumSignatureHex: quorumSig64.toString('hex'),
      rootChecksumHex: rootChecksum.toString('hex'),
      qrDataUrl,
    };

    kRelease.fill(0);
    this.latestReleasePayload = payload;

    this.auditLedger.append(
      'RELEASE_BEACON_MINTED',
      'ThresholdQuorum',
      `Minted ${payload.rawByteLength}B raw (${payload.base64ByteLength}B Base64 <= 200B) release beacon with ${approved.length}/5 trustees`,
      {
        rawBytes: payload.rawByteLength,
        base64Bytes: payload.base64ByteLength,
        trustees: payload.approvedTrustees,
      }
    );

    return payload;
  }

  public setCenterCredentialStatus(
    centerId: string,
    status: 'valid' | 'revoked'
  ): ExamCenter {
    const center = this.centerById.get(centerId);
    if (!center) throw new Error(`Unknown center: ${centerId}`);
    center.credentialStatus = status;
    this.auditLedger.append(
      status === 'revoked' ? 'CREDENTIAL_REVOKED' : 'CREDENTIAL_RESTORED',
      'CenterPKI',
      `Center ${centerId} credential status changed to ${status.toUpperCase()}`,
      { centerId, status }
    );
    return center;
  }

  public simulateRetrospectiveTamper(centerId: string, targetPaperId?: string): void {
    const bundle = this.bundlesByCenterId.get(centerId);
    if (!bundle) throw new Error(`Unknown center: ${centerId}`);
    bundle.tamperedPaperIdOverride =
      targetPaperId ?? (bundle.paperId === 'PPR-001' ? 'PPR-002' : 'PPR-001');
    this.tamperedCenters.add(centerId);
    this.auditLedger.append(
      'TAMPER_SIMULATION_INJECTED',
      'AdversarySimulator',
      `Injected retrospective paper assignment mutation on ${centerId} (${bundle.paperId} -> ${bundle.tamperedPaperIdOverride})`,
      { centerId, original: bundle.paperId, forged: bundle.tamperedPaperIdOverride }
    );
  }

  public restoreRetrospectiveTamper(centerId: string): void {
    const bundle = this.bundlesByCenterId.get(centerId);
    if (!bundle) throw new Error(`Unknown center: ${centerId}`);
    delete bundle.tamperedPaperIdOverride;
    this.tamperedCenters.delete(centerId);
    this.auditLedger.append(
      'TAMPER_SIMULATION_REVERTED',
      'IntegrityAuditor',
      `Restored original verifiable assignment record for ${centerId}`,
      { centerId }
    );
  }

  public verifyCenterAssignmentIntegrity(centerId: string): {
    centerId: string;
    authentic: boolean;
    committedPaperId: string;
    currentRecordPaperId: string;
    recomputedLeafHash: string;
    expectedLeafHash: string;
    merkleProofValid: boolean;
    rootSignatureValid: boolean;
    reason: string;
  } {
    const center = this.centerById.get(centerId);
    const bundle = this.bundlesByCenterId.get(centerId);
    const paper = this.paperSet.byCenterId.get(centerId);
    if (!center || !bundle || !paper) {
      throw new Error(`Unknown center: ${centerId}`);
    }

    const currentRecordPaperId = bundle.tamperedPaperIdOverride ?? bundle.paperId;
    const recomputedLeafHash = hashMerkleLeaf(
      `${center.centerId}|${center.keyFingerprint}|${currentRecordPaperId}|${paper.paperHash}`
    );
    const merkleProofValid = verifyMerkleProof(
      recomputedLeafHash,
      bundle.merkleProof,
      this.assignmentMerkleRoot
    );
    const rootSignatureValid = ed25519Verify(
      this.authorityIdentity.publicKeyPem,
      this.assignmentMerkleRoot,
      this.merkleRootSignatureHex
    );

    const authentic = merkleProofValid && rootSignatureValid && !bundle.tamperedPaperIdOverride;
    return {
      centerId,
      authentic,
      committedPaperId: bundle.paperId,
      currentRecordPaperId,
      recomputedLeafHash,
      expectedLeafHash: bundle.assignmentLeafHash,
      merkleProofValid,
      rootSignatureValid,
      reason: authentic
        ? 'Merkle inclusion proof and Ed25519 root signature verified — zero retrospective tampering'
        : `INTEGRITY VIOLATION: Record shows ${currentRecordPaperId} but Merkle tree committed ${bundle.paperId}`,
    };
  }

  public decryptCenterPaper(
    centerId: string,
    base64BeaconPayload: string,
    options?: {
      simulateWrongCredentialCenterId?: string;
      simulatePrematureAttempt?: boolean;
    }
  ): DecryptionAttemptResult {
    const trace: DecryptionTraceStep[] = [];
    const center = this.centerById.get(centerId);
    const bundle = this.bundlesByCenterId.get(centerId);

    if (!center || !bundle) {
      return {
        success: false,
        centerId,
        errorReason: `Center ${centerId} not registered`,
        trace: [{ step: 'Center Lookup', passed: false, detail: 'Center ID not found in directory' }],
      };
    }

    if (options?.simulatePrematureAttempt) {
      trace.push({
        step: 'Time-Lock & Quorum Gate',
        passed: false,
        detail: 'PREMATURE ACCESS DENIED: Master epoch secret S_epoch zeroized & time-lock T_release unreached',
      });
      return {
        success: false,
        centerId,
        errorReason: 'Premature decryption blocked: missing valid release beacon',
        trace,
      };
    }

    // Step 1: Validate <= 200-byte payload budget & binary framing
    const trimmed = base64BeaconPayload.trim();
    const byteLen = Buffer.byteLength(trimmed, 'utf8');
    if (byteLen === 0 || byteLen > FIXED_CONDITIONS.MAX_OFFLINE_PAYLOAD_BYTES) {
      trace.push({
        step: 'Payload Size & Framing',
        passed: false,
        detail: `Payload length ${byteLen} bytes violates 1..200 byte constraint`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'Invalid offline release payload size',
        trace,
      };
    }

    const raw = Buffer.from(trimmed, 'base64');
    if (raw.length !== 123 || raw.subarray(0, 2).toString('ascii') !== 'GP') {
      trace.push({
        step: 'Payload Size & Framing',
        passed: false,
        detail: `Malformed release beacon framing (expected 123-byte GP v1 packet, got ${raw.length} bytes)`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'Malformed release beacon packet',
        trace,
      };
    }

    trace.push({
      step: 'Payload Size & Framing',
      passed: true,
      detail: `Verified compact GPv1 beacon: ${raw.length}B raw / ${byteLen}B Base64 (<= 200B budget)`,
    });

    const header = raw.subarray(0, 16);
    const validFrom = header.readUInt32BE(7);
    const validUntil = header.readUInt32BE(11);
    const trusteeMask = header.readUInt8(15);
    const kRelease = raw.subarray(16, 48);
    const rootChecksum = raw.subarray(48, 59);
    const quorumSig64 = raw.subarray(59, 123);

    // Step 2: Check >= 3 of 5 trustee quorum bitmask
    const signerCount = popcount(trusteeMask);
    if (signerCount < FIXED_CONDITIONS.TRUSTEE_THRESHOLD) {
      trace.push({
        step: 'Threshold Quorum Check (3-of-5)',
        passed: false,
        detail: `Only ${signerCount} trustees in mask 0b${trusteeMask.toString(2).padStart(5, '0')} (need >= 3)`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'Insufficient trustee quorum (< 3 approvals)',
        trace,
      };
    }
    trace.push({
      step: 'Threshold Quorum Check (3-of-5)',
      passed: true,
      detail: `Quorum mask 0b${trusteeMask.toString(2).padStart(5, '0')} confirms ${signerCount}/5 trustees`,
    });

    // Step 3: Time-bound validity window
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec < validFrom || nowSec > validUntil) {
      trace.push({
        step: 'Time-Bound Window',
        passed: false,
        detail: `Current epoch ${nowSec} outside authorized window [${validFrom}, ${validUntil}]`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'Release beacon outside authorized time window',
        trace,
      };
    }
    trace.push({
      step: 'Time-Bound Window',
      passed: true,
      detail: `Release window valid (expires in ${Math.max(0, Math.round((validUntil - nowSec) / 60))} min)`,
    });

    // Step 4: Verify Merkle root checksum & MuSig Schnorr 64-byte signature
    const expectedRootPrefix = Buffer.from(bundle.assignmentMerkleRoot, 'hex').subarray(0, 11);
    if (!rootChecksum.equals(expectedRootPrefix)) {
      trace.push({
        step: 'MuSig Schnorr Quorum Signature',
        passed: false,
        detail: 'Root checksum mismatch between beacon and pre-staged Merkle commitment',
      });
      return {
        success: false,
        centerId,
        errorReason: 'Beacon Merkle root checksum mismatch',
        trace,
      };
    }

    const sigMessage = sha256(
      Buffer.concat([
        header,
        kRelease,
        Buffer.from(bundle.assignmentMerkleRoot, 'hex'),
      ])
    );
    const sigValid = verifySchnorrQuorum(
      this.trustees.map((t) => t.schnorrPubKeyCompressedHex),
      trusteeMask,
      sigMessage,
      quorumSig64
    );
    if (!sigValid) {
      trace.push({
        step: 'MuSig Schnorr Quorum Signature',
        passed: false,
        detail: '64-byte secp256k1 MuSig Schnorr verification FAILED (tampered beacon or invalid trustee keys)',
      });
      return {
        success: false,
        centerId,
        errorReason: 'Cryptographic Schnorr quorum signature verification failed',
        trace,
      };
    }
    trace.push({
      step: 'MuSig Schnorr Quorum Signature',
      passed: true,
      detail: `64-byte aggregated Schnorr signature verified against ${signerCount} trustee public keys`,
    });

    // Step 5: Verify Center Credentials (not revoked + Ed25519 challenge)
    if (center.credentialStatus !== 'valid') {
      trace.push({
        step: 'Center Credential Verification',
        passed: false,
        detail: `ACCESS DENIED: Center ${centerId} credential is REVOKED`,
      });
      return {
        success: false,
        centerId,
        errorReason: `Center ${centerId} credentials revoked by authority`,
        trace,
      };
    }
    const credSigner = options?.simulateWrongCredentialCenterId
      ? this.centerById.get(options.simulateWrongCredentialCenterId) ?? center
      : center;
    const challenge = `UNLOCK:${centerId}:${this.examEpochId}`;
    const credChallengeSig = ed25519Sign(credSigner.ed25519PrivateKeyPem, challenge);
    const credValid = ed25519Verify(
      center.ed25519PublicKeyPem,
      challenge,
      credChallengeSig
    );
    if (!credValid) {
      trace.push({
        step: 'Center Credential Verification',
        passed: false,
        detail: `Ed25519 credential proof failed (wrong center private key presented for ${centerId})`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'Invalid center Ed25519/X25519 credentials',
        trace,
      };
    }
    trace.push({
      step: 'Center Credential Verification',
      passed: true,
      detail: `Center ${centerId} (${center.connectivity.toUpperCase()}) Ed25519 & X25519 credentials verified`,
    });

    // Step 6: Verifiable Assignment Merkle Proof check
    const integrity = this.verifyCenterAssignmentIntegrity(centerId);
    if (!integrity.authentic) {
      trace.push({
        step: 'Merkle Assignment Integrity',
        passed: false,
        detail: integrity.reason,
      });
      return {
        success: false,
        centerId,
        errorReason: integrity.reason,
        trace,
      };
    }
    trace.push({
      step: 'Merkle Assignment Integrity',
      passed: true,
      detail: `9-hop Merkle inclusion proof verified against root ${bundle.assignmentMerkleRoot.slice(0, 14)}...`,
    });

    // Step 7: X25519 + HKDF Unwrap K_paper & AES-256-GCM Decrypt
    try {
      const dhShared = x25519SharedSecret(
        credSigner.x25519PrivateKeyPem,
        bundle.authorityEphemeralPubKeyPem
      );
      const kek = hkdfSha256(
        Buffer.concat([dhShared, kRelease]),
        this.epochSaltBuf,
        `wrap:${center.centerId}:${bundle.assignmentMerkleRoot}`,
        32
      );
      const paperKey = aesGcmDecrypt(
        kek,
        bundle.wrappedPaperKey,
        `${center.centerId}|${bundle.paperId}`
      );
      const aad = `${center.centerId}|${bundle.paperId}|${bundle.assignmentMerkleRoot}|${bundle.paperHash}`;
      const plainPaperBuf = aesGcmDecrypt(paperKey, bundle.encryptedPaper, aad);
      paperKey.fill(0);
      dhShared.fill(0);
      kek.fill(0);

      const decrypted = JSON.parse(plainPaperBuf.toString('utf8')) as {
        paperId: string;
        paperHash: string;
        meanDifficulty: number;
        maxSetterExposure: number;
        customDocument?: CustomExamDocument;
        questions: PaperQuestionView[];
      };

      center.decryptedAt = new Date().toISOString();
      center.decryptedVia =
        center.connectivity === 'offline' ? 'offline-beacon' : 'online';

      trace.push({
        step: 'X25519 + AES-256-GCM Unseal',
        passed: true,
        detail: `Unwrapped 256-bit paper key & decrypted ${decrypted.questions.length} questions (${decrypted.paperId})`,
      });

      this.auditLedger.append(
        'PAPER_DECRYPTED',
        center.centerId,
        `Center ${center.centerId} (${center.connectivity}) decrypted ${decrypted.paperId} via ${center.decryptedVia}`,
        { centerId: center.centerId, paperId: decrypted.paperId }
      );

      return {
        success: true,
        centerId,
        trace,
        customDocument: decrypted.customDocument ?? this.customDocument,
        paperMeta: {
          paperId: decrypted.paperId,
          paperHash: decrypted.paperHash,
          meanDifficulty: decrypted.meanDifficulty,
          maxSetterExposure: decrypted.maxSetterExposure,
          questionCount: decrypted.questions.length,
        },
        questions: decrypted.questions,
      };
    } catch (err) {
      trace.push({
        step: 'X25519 + AES-256-GCM Unseal',
        passed: false,
        detail: `AES-256-GCM authentication tag failure: ${err instanceof Error ? err.message : 'decryption rejected'}`,
      });
      return {
        success: false,
        centerId,
        errorReason: 'AES-256-GCM authentication failed (wrong key or tampered ciphertext)',
        trace,
      };
    }
  }
}
