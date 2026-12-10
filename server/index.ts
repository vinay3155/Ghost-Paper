import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { LeakAttributionEngine, type LeakedItemInput } from './engine/leakAttribution.ts';
import { GhostPaperSystem } from './engine/releaseOrchestrator.ts';
import { FIXED_CONDITIONS } from './engine/types.ts';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

let system = new GhostPaperSystem({ timeLockIterations: 80_000 });
let forensics = new LeakAttributionEngine(system);

function buildOverviewPayload() {
  const approvedCount = system.getApprovedTrustees().length;
  const offlineCenters = system.centers.filter((c) => c.connectivity === 'offline').length;
  const decryptedCount = system.centers.filter((c) => Boolean(c.decryptedAt)).length;
  const offlineDecryptedCount = system.centers.filter(
    (c) => c.connectivity === 'offline' && Boolean(c.decryptedAt)
  ).length;
  const ledgerCheck = system.auditLedger.verifyChain();

  return {
    examEpochId: system.examEpochId,
    customDocument: system.customDocument,
    syllabusSource: system.bank.syllabusSource,
    fixedConditions: FIXED_CONDITIONS,
    topics: system.bank.topics,
    stats: system.paperSet.stats,
    centersSummary: {
      total: system.centers.length,
      online: system.centers.length - offlineCenters,
      offline: offlineCenters,
      decrypted: decryptedCount,
      offlineDecrypted: offlineDecryptedCount,
      revoked: system.centers.filter((c) => c.credentialStatus === 'revoked').length,
      tampered: system.tamperedCenters.size,
    },
    merkle: {
      root: system.assignmentMerkleRoot,
      signatureHex: system.merkleRootSignatureHex,
      authorityFingerprint: system.authorityIdentity.fingerprint,
      treeHeight: system.merkleTree.layers.length - 1,
      leafCount: system.merkleTree.leafCount,
    },
    timeLock: {
      seedPrefix: system.timeLockSeedHex.slice(0, 16),
      iterations: system.timeLockIterations,
      solved: Boolean(system.timeLockResult),
      result: system.timeLockResult,
    },
    trustees: system.trustees.map((t) => ({
      index: t.index,
      trusteeId: t.trusteeId,
      name: t.name,
      role: t.role,
      approved: t.approved,
      approvedAt: t.approvedAt ?? null,
      schnorrPubKeyPrefix: t.schnorrPubKeyCompressedHex.slice(0, 18),
      shareIndex: t.index + 1,
      sharePreviewHex: t.decryptedShare ? t.decryptedShare.valueHex.slice(0, 18) + '...' : 'ENCRYPTED (X25519)',
    })),
    approvedTrusteeCount: approvedCount,
    passkeyReadyForReceiver: Boolean(system.latestReleasePayload),
    passkeyByteLength: system.latestReleasePayload?.base64ByteLength ?? null,
    auditStatus: ledgerCheck,
  };
}

function buildSenderDashboardPayload() {
  const sampleQuestions = system.bank.topics.map((_, topicIdx) => {
    const q = system.bank.byTopic.get(topicIdx)![0];
    return {
      questionId: q.questionId,
      topic: q.topic,
      difficulty: q.difficulty,
      tier: q.tier,
      stem: q.stem,
      options: q.options,
    };
  });
  const sampleBundle = system.bundlesByCenterId.get('CTR-412')!;
  return {
    examEpochId: system.examEpochId,
    customDocument: system.customDocument,
    syllabusSource: system.bank.syllabusSource,
    syllabusText: system.syllabusText,
    topics: system.bank.topics,
    sampleQuestions,
    stats: system.paperSet.stats,
    totalCenters: system.centers.length,
    onlineCenters: FIXED_CONDITIONS.ONLINE_CENTERS,
    offlineCenters: FIXED_CONDITIONS.OFFLINE_CENTERS,
    encryptedPreviewHex: sampleBundle.encryptedPaper.ciphertextHex.slice(0, 160) + '...',
    merkleRoot: system.assignmentMerkleRoot,
    approvedCount: system.getApprovedTrustees().length,
    threshold: FIXED_CONDITIONS.TRUSTEE_THRESHOLD,
    quorumReached: Boolean(system.latestReleasePayload),
  };
}

function buildTrusteeDashboardPayload() {
  const approvedCount = system.getApprovedTrustees().length;
  // IMPORTANT: Never expose passkey or receiver link in Trustee payload!
  return {
    examEpochId: system.examEpochId,
    documentTitle: system.customDocument.title,
    sentAt: system.customDocument.sentAt,
    syllabusSource: system.bank.syllabusSource,
    totalCenters: system.centers.length,
    approvedCount,
    threshold: FIXED_CONDITIONS.TRUSTEE_THRESHOLD,
    quorumReached: approvedCount >= FIXED_CONDITIONS.TRUSTEE_THRESHOLD && Boolean(system.latestReleasePayload),
    trustees: system.trustees.map((t) => ({
      trusteeId: t.trusteeId,
      name: t.name,
      role: t.role,
      approved: t.approved,
      approvedAt: t.approvedAt ?? null,
    })),
  };
}

function buildReceiverDashboardPayload(centerId: string) {
  const center = system.centerById.get(centerId);
  const paper = system.paperSet.byCenterId.get(centerId);
  if (!center || !paper) {
    throw new Error(`Center ${centerId} not found`);
  }
  const approvedCount = system.getApprovedTrustees().length;
  const quorumReached =
    approvedCount >= FIXED_CONDITIONS.TRUSTEE_THRESHOLD &&
    Boolean(system.latestReleasePayload);
  const passkeyAvailable = quorumReached && center.credentialStatus === 'valid';

  return {
    centerId: center.centerId,
    centerName: center.name,
    region: center.region,
    connectivity: center.connectivity,
    credentialStatus: center.credentialStatus,
    paperId: paper.paperId,
    documentTitle: system.customDocument.title,
    sentAt: system.customDocument.sentAt,
    decryptedAt: center.decryptedAt ?? null,
    approvedCount,
    threshold: FIXED_CONDITIONS.TRUSTEE_THRESHOLD,
    quorumReached,
    passkeyAvailable,
    passkey: passkeyAvailable
      ? {
          base64Payload: system.latestReleasePayload!.base64Payload,
          base64ByteLength: system.latestReleasePayload!.base64ByteLength,
          rawByteLength: system.latestReleasePayload!.rawByteLength,
          qrDataUrl: system.latestReleasePayload!.qrDataUrl,
        }
      : null,
  };
}

app.get('/api/overview', (_req: Request, res: Response) => {
  res.json(buildOverviewPayload());
});

app.get('/api/centers', (req: Request, res: Response) => {
  const connectivity = req.query.connectivity as string | undefined;
  const search = ((req.query.search as string) ?? '').trim().toLowerCase();
  const limit = Math.min(500, Math.max(1, Number(req.query.limit ?? 60)));
  const offset = Math.max(0, Number(req.query.offset ?? 0));

  const gridTiles = system.centers.map((c) => ({
    centerId: c.centerId,
    connectivity: c.connectivity,
    credentialStatus: c.credentialStatus,
    decrypted: Boolean(c.decryptedAt),
    tampered: system.tamperedCenters.has(c.centerId),
    meanDifficulty: system.paperSet.byCenterId.get(c.centerId)!.meanDifficulty,
  }));

  const filtered = system.centers.filter((c) => {
    if (connectivity === 'online' || connectivity === 'offline') {
      if (c.connectivity !== connectivity) return false;
    }
    if (search) {
      return (
        c.centerId.toLowerCase().includes(search) ||
        c.name.toLowerCase().includes(search) ||
        c.region.toLowerCase().includes(search)
      );
    }
    return true;
  });

  const page = filtered.slice(offset, offset + limit).map((c) => {
    const paper = system.paperSet.byCenterId.get(c.centerId)!;
    return {
      index: c.index,
      centerId: c.centerId,
      name: c.name,
      region: c.region,
      connectivity: c.connectivity,
      credentialStatus: c.credentialStatus,
      keyFingerprint: c.keyFingerprint,
      decryptedAt: c.decryptedAt ?? null,
      decryptedVia: c.decryptedVia ?? null,
      tampered: system.tamperedCenters.has(c.centerId),
      paperId: paper.paperId,
      meanDifficulty: paper.meanDifficulty,
      maxSetterExposure: paper.maxSetterExposure,
      paperHashPrefix: paper.paperHash.slice(0, 16),
    };
  });

  res.json({
    totalFiltered: filtered.length,
    offset,
    limit,
    centers: page,
    gridTiles,
  });
});

app.get('/api/centers/:centerId/paper', (req: Request, res: Response) => {
  const centerId = String(req.params.centerId).toUpperCase();
  const center = system.centerById.get(centerId);
  const paper = system.paperSet.byCenterId.get(centerId);
  const bundle = system.bundlesByCenterId.get(centerId);

  if (!center || !paper || !bundle) {
    res.status(404).json({ error: `Center ${centerId} not found` });
    return;
  }

  const integrity = system.verifyCenterAssignmentIntegrity(centerId);
  res.json({
    center: {
      centerId: center.centerId,
      name: center.name,
      region: center.region,
      connectivity: center.connectivity,
      credentialStatus: center.credentialStatus,
      keyFingerprint: center.keyFingerprint,
      decryptedAt: center.decryptedAt ?? null,
    },
    paper: {
      paperId: paper.paperId,
      questionCount: paper.questionIds.length,
      totalMarks: paper.questionIds.length,
      totalDifficulty: paper.totalDifficulty,
      meanDifficulty: paper.meanDifficulty,
      maxSetterExposure: paper.maxSetterExposure,
      topicCounts: paper.topicCounts,
      setterCounts: paper.setterCounts,
      paperHash: paper.paperHash,
    },
    sealedCapsule: {
      assignmentLeafHash: bundle.assignmentLeafHash,
      assignmentMerkleRoot: bundle.assignmentMerkleRoot,
      merkleProof: bundle.merkleProof,
      ivHex: bundle.encryptedPaper.ivHex,
      authTagHex: bundle.encryptedPaper.authTagHex,
      ciphertextPreviewHex: bundle.encryptedPaper.ciphertextHex.slice(0, 96) + '...',
      ciphertextBytes: bundle.encryptedPaper.ciphertextHex.length / 2,
    },
    integrity,
  });
});

app.get('/api/sender/dashboard', (_req: Request, res: Response) => {
  res.json(buildSenderDashboardPayload());
});

app.get('/api/sender/questions', (req: Request, res: Response) => {
  const topicFilter = String(req.query.topic ?? 'ALL');
  const tierFilter = String(req.query.tier ?? 'ALL');
  const search = String(req.query.search ?? '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 50)));

  const filtered = system.bank.questions.filter((q) => {
    if (topicFilter !== 'ALL' && q.topic !== topicFilter) return false;
    if (tierFilter !== 'ALL' && q.tier !== tierFilter) return false;
    if (search) {
      return (
        q.questionId.toLowerCase().includes(search) ||
        q.topic.toLowerCase().includes(search) ||
        q.stem.toLowerCase().includes(search) ||
        q.options.some((o) => o.toLowerCase().includes(search))
      );
    }
    return true;
  });

  const totalFiltered = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const items = filtered.slice(start, start + limit).map((q) => ({
    questionId: q.questionId,
    topic: q.topic,
    setterId: q.setterId,
    difficulty: q.difficulty,
    tier: q.tier,
    stem: q.stem,
    options: q.options,
    correctIndex: q.correctIndex,
  }));

  res.json({
    totalBankQuestions: system.bank.questions.length,
    totalFiltered,
    page: safePage,
    limit,
    totalPages,
    topics: system.bank.topics,
    questions: items,
  });
});

app.get('/api/trustee/dashboard', (_req: Request, res: Response) => {
  res.json(buildTrusteeDashboardPayload());
});

app.get('/api/receiver/dashboard/:centerId', (req: Request, res: Response) => {
  try {
    const centerId = String(req.params.centerId).toUpperCase();
    res.json(buildReceiverDashboardPayload(centerId));
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Center not found' });
  }
});

app.post('/api/trustees/:trusteeId/approve', async (req: Request, res: Response) => {
  try {
    const trusteeId = String(req.params.trusteeId).toUpperCase();
    const approved = Boolean(req.body?.approved);
    const updated = system.setTrusteeApproval(trusteeId, approved);

    // Automatically solve time-lock & mint passkey for Receiver once >=3 of 5 approve
    // (Passkey is NEVER returned to Trustee response!)
    if (system.getApprovedTrustees().length >= FIXED_CONDITIONS.TRUSTEE_THRESHOLD) {
      system.solveTimeLock();
      await system.mintReleasePayload();
    }

    res.json({
      trusteeId: updated.trusteeId,
      approved: updated.approved,
      dashboard: buildTrusteeDashboardPayload(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid request' });
  }
});

app.post('/api/timelock/solve', (_req: Request, res: Response) => {
  const result = system.solveTimeLock();
  res.json({ timeLock: result, overview: buildOverviewPayload() });
});

app.post('/api/release/mint', async (_req: Request, res: Response) => {
  try {
    const payload = await system.mintReleasePayload();
    res.json({ releasePayload: payload, overview: buildOverviewPayload() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Mint failed' });
  }
});

app.post('/api/release/reset', (_req: Request, res: Response) => {
  system.resetReleaseState();
  res.json({
    overview: buildOverviewPayload(),
    dashboard: buildTrusteeDashboardPayload(),
  });
});

app.post('/api/centers/:centerId/credential', (req: Request, res: Response) => {
  try {
    const centerId = String(req.params.centerId).toUpperCase();
    const status = req.body?.status === 'revoked' ? 'revoked' : 'valid';
    const center = system.setCenterCredentialStatus(centerId, status);
    res.json({ centerId: center.centerId, credentialStatus: center.credentialStatus });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
  }
});

app.post('/api/centers/:centerId/decrypt', (req: Request, res: Response) => {
  const centerId = String(req.params.centerId).toUpperCase();
  const payload = String(req.body?.payload ?? '');
  const simulateWrongCredentialCenterId = req.body?.simulateWrongCredentialCenterId
    ? String(req.body.simulateWrongCredentialCenterId).toUpperCase()
    : undefined;
  const simulatePrematureAttempt = Boolean(req.body?.simulatePrematureAttempt);

  const result = system.decryptCenterPaper(centerId, payload, {
    simulateWrongCredentialCenterId,
    simulatePrematureAttempt,
  });

  res.status(result.success ? 200 : 403).json(result);
});

app.post('/api/centers/:centerId/tamper', (req: Request, res: Response) => {
  try {
    const centerId = String(req.params.centerId).toUpperCase();
    const action = req.body?.action === 'restore' ? 'restore' : 'tamper';
    if (action === 'tamper') {
      system.simulateRetrospectiveTamper(centerId, req.body?.targetPaperId);
    } else {
      system.restoreRetrospectiveTamper(centerId);
    }
    const integrity = system.verifyCenterAssignmentIntegrity(centerId);
    res.json({ integrity, overview: buildOverviewPayload() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Tamper action failed' });
  }
});

app.get('/api/centers/:centerId/integrity', (req: Request, res: Response) => {
  try {
    const centerId = String(req.params.centerId).toUpperCase();
    res.json(system.verifyCenterAssignmentIntegrity(centerId));
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
  }
});

app.get('/api/audit', (_req: Request, res: Response) => {
  res.json({
    verification: system.auditLedger.verifyChain(),
    ledgerPublicKeyFingerprint: system.auditLedger.getPublicKeyFingerprint(),
    entries: system.auditLedger.getEntries().reverse(),
  });
});

app.post('/api/forensics/simulate', (req: Request, res: Response) => {
  try {
    const mode = req.body?.mode ?? 'single';
    const centerId = req.body?.centerId ? String(req.body.centerId).toUpperCase() : 'CTR-412';
    const secondCenterId = req.body?.secondCenterId
      ? String(req.body.secondCenterId).toUpperCase()
      : 'CTR-108';
    const count = Number(req.body?.count ?? 14);

    const sim = forensics.generateSimulatedLeak({
      mode,
      centerId,
      secondCenterId,
      count,
    });
    const report = forensics.analyzeLeak(sim.items);
    system.auditLedger.append(
      'LEAK_FORENSICS_RUN',
      'LeakIntelligenceEngine',
      `Simulated ${mode} leak (${sim.items.length} items) -> classified ${report.classification}`,
      { mode, classification: report.classification, top: report.topCandidates[0]?.centerId }
    );
    res.json({
      scenarioDescription: sim.scenarioDescription,
      groundTruthCenters: sim.groundTruthCenters,
      simulatedItems: sim.items,
      report,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Simulation failed' });
  }
});

app.post('/api/forensics/analyze', (req: Request, res: Response) => {
  try {
    let items: LeakedItemInput[] = [];
    if (Array.isArray(req.body?.items)) {
      items = req.body.items
        .map((it: { stem?: string; options?: string[] }) => ({
          stem: String(it?.stem ?? '').trim(),
          options: Array.isArray(it?.options) ? it.options.map(String) : undefined,
        }))
        .filter((it: LeakedItemInput) => it.stem.length > 0);
    } else if (typeof req.body?.rawText === 'string') {
      items = req.body.rawText
        .split(/\r?\n+/)
        .map((line: string) => line.trim())
        .filter((line: string) => line.length > 10)
        .map((stem: string) => ({ stem }));
    }

    if (items.length === 0) {
      res.status(400).json({ error: 'Provide at least one leaked question line (>10 chars)' });
      return;
    }

    const report = forensics.analyzeLeak(items);
    system.auditLedger.append(
      'CUSTOM_LEAK_ANALYZED',
      'LeakIntelligenceEngine',
      `Analyzed ${items.length} custom leaked snippets -> ${report.classification}`,
      { count: items.length, classification: report.classification }
    );
    res.json({ report });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Analysis failed' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const role = String(req.body?.role ?? '').toLowerCase();
  const identifier = String(req.body?.identifier ?? '').trim();
  const secret = String(req.body?.secret ?? '').trim();

  if (role === 'sender') {
    if (
      (identifier.toLowerCase() === 'sender' ||
        identifier.toLowerCase() === 'controller@ghostpaper.edu') &&
      secret === 'sender123'
    ) {
      res.json({
        authenticated: true,
        role: 'sender',
        displayName: 'Exam Controller (Sender)',
        id: 'SENDER-AUTH',
      });
      return;
    }
    res.status(401).json({ error: 'Invalid Sender ID or Password (Demo: sender / sender123)' });
    return;
  }

  if (role === 'trustee') {
    const rawId = identifier.toUpperCase().replace(/\s+/g, '');
    const numMatch = rawId.match(/^(?:TST-?|TRUSTEE-?)?0*([1-5])$/);
    const tid = numMatch ? `TST-0${numMatch[1]}` : rawId;
    const trustee = system.trustees.find((t) => t.trusteeId === tid);
    if (!trustee) {
      res.status(404).json({ error: `Trustee ${identifier || '(empty)'} not found (Use TST-01 to TST-05)` });
      return;
    }
    if (secret !== 'trustee123') {
      res.status(401).json({ error: 'Invalid Trustee PIN (Demo PIN: trustee123)' });
      return;
    }
    res.json({
      authenticated: true,
      role: 'trustee',
      displayName: trustee.name,
      id: trustee.trusteeId,
      subRole: trustee.role,
    });
    return;
  }

  if (role === 'receiver') {
    const rawCid = identifier.toUpperCase().replace(/\s+/g, '');
    const cNumMatch = rawCid.match(/^(?:CTR-?)?0*(\d{1,3})$/);
    const cid = cNumMatch ? `CTR-${cNumMatch[1].padStart(3, '0')}` : rawCid;
    const center = system.centerById.get(cid);
    if (!center) {
      res.status(404).json({ error: `Center ${cid || '(empty)'} not found (Use CTR-001 to CTR-500)` });
      return;
    }
    if (secret !== 'center123') {
      res.status(401).json({ error: 'Invalid Center Passcode (Demo Passcode: center123)' });
      return;
    }
    res.json({
      authenticated: true,
      role: 'receiver',
      displayName: center.name,
      id: center.centerId,
      connectivity: center.connectivity,
      credentialStatus: center.credentialStatus,
    });
    return;
  }

  res.status(400).json({ error: 'Unsupported role login' });
});

app.post('/api/sender/send', (req: Request, res: Response) => {
  const title = String(req.body?.title ?? '').trim();
  const senderNote = String(req.body?.senderNote ?? '').trim();
  const syllabusText = String(req.body?.syllabusText ?? '').trim();
  system = new GhostPaperSystem({
    timeLockIterations: 80_000,
    syllabusText,
    customDocument: {
      title: title || 'VERTECHX National Cybersecurity Assessment 2026',
      senderNote:
        senderNote ||
        'Confidential Exam Package: Open strictly at exam start with 3-of-5 Trustee Unlock Passkey.',
    },
  });
  forensics = new LeakAttributionEngine(system);
  res.json({
    overview: buildOverviewPayload(),
    senderDashboard: buildSenderDashboardPayload(),
  });
});

app.get('/api/intercept/:centerId', (req: Request, res: Response) => {
  const centerId = String(req.params.centerId).toUpperCase();
  const bundle = system.bundlesByCenterId.get(centerId);
  const center = system.centerById.get(centerId);
  if (!bundle || !center) {
    res.status(404).json({ error: `Center ${centerId} not found` });
    return;
  }
  res.json({
    centerId: center.centerId,
    paperId: bundle.paperId,
    connectivity: center.connectivity,
    status: 'LOCKED_AES_256_GCM',
    readableTextAvailable: false,
    interceptedBytes: bundle.encryptedPaper.ciphertextHex.length / 2,
    ivHex: bundle.encryptedPaper.ivHex,
    authTagHex: bundle.encryptedPaper.authTagHex,
    scrambledCiphertextHex: bundle.encryptedPaper.ciphertextHex.slice(0, 720),
    wrappedKeyCiphertextHex: bundle.wrappedPaperKey.ciphertextHex,
    messageForIntruder:
      'ACCESS DENIED: Only encrypted code is visible in transit. Cannot be read without 3-of-5 Trustee approval AND this center’s private key.',
  });
});

app.post('/api/ecosystem/regenerate', (_req: Request, res: Response) => {
  system = new GhostPaperSystem({ timeLockIterations: 80_000 });
  forensics = new LeakAttributionEngine(system);
  res.json({ overview: buildOverviewPayload() });
});

// Serve built frontend in production if dist/ exists
const distPath = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('/{*splat}', (_req: Request, res: Response) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

const PORT = Number(process.env.PORT ?? 3001);
app.listen(PORT, () => {
  console.log(
    `[GHOST PAPER] Cryptographic Examination Backend running at http://localhost:${PORT}`
  );
  console.log(
    `[GHOST PAPER] Pre-staged 500 centers (100 offline), 3,000 signed questions, Merkle root: ${system.assignmentMerkleRoot.slice(0, 16)}...`
  );
});
