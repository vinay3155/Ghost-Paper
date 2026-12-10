import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  buildMerkleTree,
  generateSchnorrKeypair,
  getMerkleProof,
  hashMerkleLeaf,
  shamirCombine,
  shamirSplit,
  signSchnorrQuorum,
  verifyMerkleProof,
  verifySchnorrQuorum,
} from '../server/crypto/primitives.ts';
import { LeakAttributionEngine } from '../server/engine/leakAttribution.ts';
import { GhostPaperSystem } from '../server/engine/releaseOrchestrator.ts';
import { FIXED_CONDITIONS } from '../server/engine/types.ts';

test('Cryptographic primitives: Shamir 3-of-5 GF(256), AES-256-GCM, MuSig Schnorr 64B, Merkle tree', () => {
  // 1. Shamir 3-of-5 over GF(256)
  const secret = crypto.randomBytes(32);
  const shares = shamirSplit(secret, 3, 5);
  assert.equal(shares.length, 5);
  const recA = shamirCombine([shares[0], shares[2], shares[4]]);
  const recB = shamirCombine([shares[1], shares[3], shares[4]]);
  assert.deepEqual(recA, secret);
  assert.deepEqual(recB, secret);
  // Insufficient (2-of-5) must NOT recover secret
  const recFail = shamirCombine([shares[0], shares[1]]);
  assert.notDeepEqual(recFail, secret);

  // 2. AES-256-GCM tamper detection
  const key = crypto.randomBytes(32);
  const msg = Buffer.from('CONFIDENTIAL EXAM PAPER', 'utf8');
  const aad = 'CTR-001|PPR-001';
  const enc = aesGcmEncrypt(key, msg, aad);
  assert.deepEqual(aesGcmDecrypt(key, enc, aad), msg);
  assert.throws(() => aesGcmDecrypt(key, enc, 'CTR-002|PPR-001'));

  // 3. MuSig 3-of-5 Schnorr 64-byte quorum signature
  const trustees = Array.from({ length: 5 }, () => generateSchnorrKeypair());
  const pubkeys = trustees.map((t) => t.publicKeyCompressedHex);
  const mask = 0b10110; // trustees 1, 2, 4
  const signerKeys = new Map<number, string>([
    [1, trustees[1].secretKeyHex],
    [2, trustees[2].secretKeyHex],
    [4, trustees[4].secretKeyHex],
  ]);
  const digest = crypto.createHash('sha256').update('release-beacon-v1').digest();
  const sig64 = signSchnorrQuorum(pubkeys, signerKeys, mask, digest);
  assert.equal(sig64.length, 64);
  assert.equal(verifySchnorrQuorum(pubkeys, mask, digest, sig64), true);
  assert.equal(verifySchnorrQuorum(pubkeys, 0b10111, digest, sig64), false);

  // 4. Merkle inclusion proof
  const leaves = Array.from({ length: 500 }, (_, i) => hashMerkleLeaf(`leaf-${i}`));
  const tree = buildMerkleTree(leaves);
  const proof42 = getMerkleProof(tree, 42);
  assert.equal(verifyMerkleProof(leaves[42], proof42, tree.root), true);
  assert.equal(verifyMerkleProof(hashMerkleLeaf('tampered'), proof42, tree.root), false);
});

test('GHOST PAPER Fixed Conditions & End-to-End Cryptographic Ecosystem', async () => {
  const sys = new GhostPaperSystem({ timeLockIterations: 15_000 });

  // Fixed Condition 1: 500 centers, 20% (100) offline
  assert.equal(sys.centers.length, FIXED_CONDITIONS.TOTAL_CENTERS);
  const offlineCount = sys.centers.filter((c) => c.connectivity === 'offline').length;
  assert.equal(offlineCount, FIXED_CONDITIONS.OFFLINE_CENTERS);

  // Fixed Condition 2: 3,000 questions across 10 topics; 40 setters with 75 items each
  assert.equal(sys.bank.questions.length, FIXED_CONDITIONS.TOTAL_QUESTIONS);
  assert.equal(sys.bank.byTopic.size, FIXED_CONDITIONS.TOTAL_TOPICS);
  for (let t = 0; t < FIXED_CONDITIONS.TOTAL_TOPICS; t++) {
    assert.equal(sys.bank.byTopic.get(t)!.length, 300);
  }
  assert.equal(sys.bank.setters.length, FIXED_CONDITIONS.TOTAL_SETTERS);
  for (const s of sys.bank.setters) {
    assert.equal(s.itemCount, FIXED_CONDITIONS.ITEMS_PER_SETTER);
  }

  // Fixed Condition 3: 90 questions per paper, 9 per topic, 1 mark each, max 6 per setter, distinct & balanced
  assert.equal(sys.paperSet.papers.length, 500);
  assert.equal(sys.paperSet.stats.uniquePaperSignatures, 500);
  assert.ok(sys.paperSet.stats.maxSetterExposureObserved <= 6);
  for (const p of sys.paperSet.papers) {
    assert.equal(p.questionIds.length, 90);
    for (const count of Object.values(p.topicCounts)) {
      assert.equal(count, 9);
    }
    for (const sCount of Object.values(p.setterCounts)) {
      assert.ok(sCount <= 6);
    }
  }

  // Fixed Condition 4 & 5: 5 trustees, <3 cannot mint; time-lock required; >=3 produces <=200B payload
  sys.setTrusteeApproval('TST-01', true);
  sys.setTrusteeApproval('TST-02', true);
  await assert.rejects(() => sys.mintReleasePayload(), /Insufficient trustee approvals/);

  sys.setTrusteeApproval('TST-04', true);
  await assert.rejects(() => sys.mintReleasePayload(), /Time-lock/);

  sys.solveTimeLock();
  const payload = await sys.mintReleasePayload();
  assert.ok(payload.rawByteLength <= 200);
  assert.ok(payload.base64ByteLength <= 200);

  // Offline center (CTR-412) decrypts successfully using <=200B payload + valid credentials
  const okAttempt = sys.decryptCenterPaper('CTR-412', payload.base64Payload);
  assert.equal(okAttempt.success, true);
  assert.equal(okAttempt.questions?.length, 90);

  // Wrong center credential must fail
  const wrongKeyAttempt = sys.decryptCenterPaper('CTR-412', payload.base64Payload, {
    simulateWrongCredentialCenterId: 'CTR-001',
  });
  assert.equal(wrongKeyAttempt.success, false);

  // Revoked center credential must fail
  sys.setCenterCredentialStatus('CTR-450', 'revoked');
  const revokedAttempt = sys.decryptCenterPaper('CTR-450', payload.base64Payload);
  assert.equal(revokedAttempt.success, false);

  // Retrospective assignment tampering must be caught by Merkle verification & block decrypt
  sys.simulateRetrospectiveTamper('CTR-420', 'PPR-001');
  const integrity = sys.verifyCenterAssignmentIntegrity('CTR-420');
  assert.equal(integrity.authentic, false);
  const tamperedDecrypt = sys.decryptCenterPaper('CTR-420', payload.base64Payload);
  assert.equal(tamperedDecrypt.success, false);

  // Audit chain must remain cryptographically valid
  assert.equal(sys.auditLedger.verifyChain().valid, true);
});

test('Intelligent Leak Attribution: single, altered, partial-ambiguous, mixed-source collusion, fabricated', () => {
  const sys = new GhostPaperSystem({ timeLockIterations: 5_000 });
  const forensics = new LeakAttributionEngine(sys);

  // 1. Single center partial leak
  const simSingle = forensics.generateSimulatedLeak({
    mode: 'single',
    centerId: 'CTR-412',
    count: 14,
  });
  const repSingle = forensics.analyzeLeak(simSingle.items);
  assert.equal(repSingle.classification, 'HIGH_CONFIDENCE_SINGLE');
  assert.equal(repSingle.topCandidates[0].centerId, 'CTR-412');
  assert.ok(repSingle.topCandidates[0].posteriorProbability > 0.9);

  // 2. Altered / OCR-noisy leak
  const simAltered = forensics.generateSimulatedLeak({
    mode: 'altered',
    centerId: 'CTR-215',
    count: 12,
  });
  const repAltered = forensics.analyzeLeak(simAltered.items);
  assert.equal(repAltered.topCandidates[0].centerId, 'CTR-215');

  // 3. Mixed-source collusion leak (2 centers)
  const simCollusion = forensics.generateSimulatedLeak({
    mode: 'collusion',
    centerId: 'CTR-412',
    secondCenterId: 'CTR-108',
  });
  const repCollusion = forensics.analyzeLeak(simCollusion.items);
  assert.equal(repCollusion.classification, 'MIXED_SOURCE_COLLUSION');
  assert.equal(repCollusion.collusionAnalysis.detected, true);
  assert.ok(
    repCollusion.collusionAnalysis.pairCenters?.includes('CTR-412') &&
      repCollusion.collusionAnalysis.pairCenters?.includes('CTR-108')
  );

  // 4. Fabricated / decoy leak
  const simFab = forensics.generateSimulatedLeak({
    mode: 'fabricated',
    centerId: 'CTR-055',
  });
  const repFab = forensics.analyzeLeak(simFab.items);
  assert.equal(repFab.classification, 'ALTERED_OR_FABRICATED');
});

test('Custom Uploaded Syllabus generates 3,000 syllabus-based questions & 500 papers', async () => {
  const syllabus = [
    'Unit 1: Quantum Key Distribution - BB84, Photon Polarization',
    'Unit 2: Blockchain Security - Smart Contracts, Consensus',
    'Unit 3: Cloud IAM - Role Policies, Federation',
    'Unit 4: Malware Reverse Engineering - Disassembly, Sandboxing',
    'Unit 5: Mobile App Hardening - Keystore, Certificate Pinning',
    'Unit 6: IoT Firmware Security - Secure Boot, JTAG Lock',
    'Unit 7: Incident Response - Forensics, Triage',
    'Unit 8: Privacy Engineering - Differential Privacy, K-Anonymity',
    'Unit 9: Zero Trust Networking - Microsegmentation, mTLS',
    'Unit 10: Secure Coding - Memory Safety, Static Analysis',
  ].join('\n');

  const sys = new GhostPaperSystem({
    timeLockIterations: 5_000,
    syllabusText: syllabus,
    customDocument: {
      title: 'Custom Syllabus Cybersecurity Exam',
      senderNote: 'Verified Syllabus Package',
    },
  });

  assert.equal(sys.bank.questions.length, 3000);
  assert.equal(sys.bank.topics[0], 'Quantum Key Distribution');
  assert.equal(sys.bank.topics[9], 'Secure Coding');
  assert.ok(sys.bank.questions[0].stem.includes('Quantum Key Distribution'));

  sys.setTrusteeApproval('TST-01', true);
  sys.setTrusteeApproval('TST-03', true);
  sys.setTrusteeApproval('TST-05', true);
  sys.solveTimeLock();
  const payload = await sys.mintReleasePayload();
  const res = sys.decryptCenterPaper('CTR-412', payload.base64Payload);
  assert.equal(res.success, true);
  assert.equal(res.customDocument?.title, 'Custom Syllabus Cybersecurity Exam');
  assert.equal(res.questions?.length, 90);
});

test('Uploaded CSV Question Bank preserves exact questions, options, answers, and avoids crypto jargon', () => {
  const csvText = [
    'No,Subject,Chapter,Question,Option A,Option B,Option C,Option D,Answer',
    '1,History,French Revolution,The French Revolution began in:,1776,1789,1799,1815,B',
    '2,History,French Revolution,The Bastille was stormed on:,14 July 1789,4 July 1776,1 May 1789,21 January 1793,A',
    '3,History,French Revolution,Louis XVI belonged to which dynasty?,Tudor,Romanov,Bourbon,Habsburg,C',
  ].join('\n');

  const sys = new GhostPaperSystem({
    timeLockIterations: 5_000,
    syllabusText: csvText,
  });

  assert.equal(sys.bank.questions.length, 3000);
  const q1 = sys.bank.questions[0];
  assert.ok(q1.stem.includes('The French Revolution began in:'));
  assert.deepEqual(q1.options, ['1776', '1789', '1799', '1815']);
  assert.equal(q1.correctIndex, 1);
  // Ensure no cybersecurity jargon leaked into History questions!
  for (const q of sys.bank.questions.slice(0, 50)) {
    assert.equal(q.stem.includes('TLS 1.3'), false);
    assert.equal(q.stem.includes('BGP-4'), false);
  }
});
