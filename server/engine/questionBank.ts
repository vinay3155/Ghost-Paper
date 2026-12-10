import crypto from 'node:crypto';
import {
  ed25519Sign,
  generateEd25519Keypair,
  sha256Hex,
} from '../crypto/primitives.ts';
import {
  FIXED_CONDITIONS,
  TOPICS,
  type DifficultyTier,
  type QuestionItem,
  type QuestionSetter,
  type TopicName,
} from './types.ts';

interface TopicSeedTemplate {
  concepts: string[];
  protocols: string[];
  mechanisms: string[];
  metrics: string[];
  flaws: string[];
}

const TOPIC_TEMPLATES: Record<TopicName, TopicSeedTemplate> = {
  'Applied Cryptography': {
    concepts: [
      'AES-256-GCM authenticated encryption',
      'Shamir Secret Sharing over GF(256)',
      'Schnorr MuSig2 threshold aggregation',
      'X25519 Diffie-Hellman key agreement',
      'HKDF-SHA256 key derivation',
      'Ed25519 deterministic signatures',
      'RFC 6962 domain-separated Merkle trees',
      'Argon2id memory-hard password hashing',
      'ChaCha20-Poly1305 AEAD framing',
      'Verifiable Sequential Time-Lock puzzles',
    ],
    protocols: [
      'TLS 1.3 handshake',
      'Noise XX protocol',
      'Signal Double Ratchet',
      'HPKE RFC 9180',
      'Threshold BLS quorum',
      'Zero-knowledge Schnorr proof',
    ],
    mechanisms: [
      '96-bit nonce uniqueness',
      'Lagrange basis interpolation at x=0',
      'key-aggregation rogue-key defense',
      'constant-time modular inversion',
      'associated authenticated data binding',
      'ephemeral forward secrecy',
    ],
    metrics: [
      '128-bit collision resistance',
      '256-bit preimage security',
      'GF(2^8) irreducible polynomial 0x11B',
      'O(log N) inclusion proof size',
      '64-byte compact signature length',
      'zero information leakage below threshold k',
    ],
    flaws: [
      'catastrophic nonce reuse under GCM',
      'rogue-key cancellation in naive multi-sig',
      'padding oracle leakage in CBC-MAC',
      'length-extension vulnerability in Merkle-Damgard',
      'second-preimage collision without 0x00/0x01 prefixes',
      'timing side-channel on secret scalar multiplication',
    ],
  },
  'Network Security': {
    concepts: [
      'BGP RPKI route origin validation',
      'DNSSEC cryptographic chain of trust',
      'mTLS mutual certificate pinning',
      'WireGuard Noise_IK handshake',
      'QUIC encrypted transport headers',
      '802.1X EAP-TLS port access control',
      'IPS anomaly signature correlation',
      'SYN cookie stateless flood mitigation',
      'VLAN hopping prevention',
      'Zero-Trust microsegmentation',
    ],
    protocols: ['BGP-4', 'OSPFv3', 'IPsec ESP', 'DTLS 1.3', 'SSHv2', 'RADIUS'],
    mechanisms: [
      'anti-replay sliding window',
      'strict reverse-path forwarding',
      'ephemeral cookie verification',
      'certificate transparency SCT checking',
      'deep packet header normalization',
      'stateful connection tracking',
    ],
    metrics: [
      'sub-millisecond packet inspection latency',
      '32-bit sequence replay window',
      'MTU fragmentation boundary',
      '99.99% DDoS absorption ratio',
      'zero-RTT replay mitigation',
      '200-byte constrained beacon budget',
    ],
    flaws: [
      'ARP cache poisoning on untrusted LANs',
      'BGP prefix hijacking via unauthenticated AS paths',
      'SSL stripping downgrade attacks',
      'DNS amplification reflection loops',
      'TCP sequence prediction spoofing',
      'split-tunnel routing leaks',
    ],
  },
  'Operating Systems': {
    concepts: [
      'SELinux mandatory access control',
      'Linux namespaces and cgroups v2',
      'KASLR kernel address space randomization',
      'seccomp-bpf syscall filtering',
      'Copy-on-Write page fault handling',
      'CFS completely fair scheduler',
      'eBPF kernel verifier safety',
      'SMAP and SMEP hardware enforcement',
      'POSIX capability bounding sets',
      'zeroization of sensitive mlock pages',
    ],
    protocols: ['POSIX IPC', 'virtio-vsock', 'futex synchronization', 'D-Bus policy', 'ptrace', 'io_uring'],
    mechanisms: [
      'page table isolation (KPTI)',
      'stack canary guard checking',
      'read-copy-update (RCU) locking',
      'priority inheritance mutexes',
      'inverted page table lookup',
      'slab allocator red-zoning',
    ],
    metrics: [
      '4 KiB virtual page granularity',
      'TLB shootdown overhead',
      'O(1) context switch dispatch',
      'zero swap-to-disk secret persistence',
      'bounded interrupt latency',
      'deterministic real-time deadline',
    ],
    flaws: [
      'TOCTOU race condition on symlinks',
      'use-after-free in kernel slab cache',
      'Meltdown speculative cache side-channel',
      'dirty COW copy-on-write race',
      'fork bomb resource exhaustion',
      'unprivileged user namespace escalation',
    ],
  },
  'Algorithms & Complexity': {
    concepts: [
      'Dijkstra shortest path with binary heap',
      'Edmonds-Karp max-flow min-cut',
      'Dynamic programming subset optimization',
      'KMP linear-time pattern matching',
      'Tarjan strongly connected components',
      'Randomized greedy set cover',
      'Simulated annealing local swap heuristic',
      'Fast Fourier Transform polynomial product',
      'A* admissible heuristic search',
      'Bellman-Ford negative cycle detection',
    ],
    protocols: ['Las Vegas randomized', 'Monte Carlo approximation', 'Divide and Conquer', 'Branch and Bound', 'Greedy Exchange', 'Amortized Potential'],
    mechanisms: [
      'path compression with union by rank',
      'rolling Rabin-Karp fingerprint',
      'memoized optimal substructure',
      'binary search over monotonic feasibility',
      'min-cut residual graph augmentation',
      'reservoir weighted sampling',
    ],
    metrics: [
      'O((V + E) log V) worst-case time',
      'O(N log N) divide-and-conquer bound',
      'O(alpha(N)) inverse Ackermann amortized cost',
      'ln(N) set-cover approximation factor',
      'NP-complete reduction preservation',
      'O(1) expected hash lookup',
    ],
    flaws: [
      'exponential blowup without memoization',
      'greedy trap on non-matroid constraints',
      'adversarial hash collision degradation to O(N^2)',
      'integer overflow in midpoint calculation',
      'unbounded recursion stack overflow',
      'biased pivot selection in quicksort',
    ],
  },
  'Database Internals': {
    concepts: [
      'Write-Ahead Logging (WAL) ARIES recovery',
      'MVCC multi-version concurrency control',
      'B+Tree latch crabbing concurrency',
      'LSM-Tree leveled compaction',
      'Serializable Snapshot Isolation (SSI)',
      'Bloom filter SSTable read bypass',
      'Two-Phase Locking (2PL) deadlock detection',
      'Hash-partitioned parallel join',
      'Buffer pool clock-sweep eviction',
      'Row-level cryptographic integrity hashing',
    ],
    protocols: ['ARIES REDO/UNDO', 'Two-Phase Commit (2PC)', 'Saga compensating tx', 'PostgreSQL VACUUM', 'RocksDB MemTable', 'SQLite WAL'],
    mechanisms: [
      'log sequence number (LSN) ordering',
      'write-skew conflict graph detection',
      'page checksum verification',
      'fuzzy checkpoint truncation',
      'covering index-only scan',
      'predicate lock gap protection',
    ],
    metrics: [
      '1% false positive Bloom filter rate',
      'write amplification factor',
      'ACID durability fsync barrier',
      'O(log_B N) disk page reads',
      'zero phantom read anomaly',
      'sub-10ms p99 point lookup',
    ],
    flaws: [
      'phantom reads under Repeatable Read without gap locks',
      'write skew under naive snapshot isolation',
      'torn page writes without doublewrite buffer',
      'long-running transaction vacuum bloat',
      'distributed 2PC coordinator blocking',
      'SQL injection via unparameterized AST string concat',
    ],
  },
  'Distributed Systems': {
    concepts: [
      'Raft leader election and log replication',
      'PBFT Byzantine fault tolerance',
      'Vector clocks and Lamport timestamps',
      'Consistent hashing with virtual nodes',
      'CRDT conflict-free replicated state',
      'Gossip protocol epidemic dissemination',
      'Chandy-Lamport global snapshot',
      'Paxos quorum intersection',
      'Fencing tokens for lease safety',
      'Quorum read-repair (R + W > N)',
    ],
    protocols: ['Raft', 'Multi-Paxos', 'HotStuff BFT', 'SWIM membership', 'gRPC HTTP/2', 'Dynamo sloppy quorum'],
    mechanisms: [
      'monotonically increasing term numbers',
      '3f + 1 Byzantine quorum bound',
      'merkle tree anti-entropy sync',
      'exponential backoff with jitter',
      'idempotency key deduplication',
      'split-brain fencing validation',
    ],
    metrics: [
      'FLP impossibility asynchronous bound',
      'CAP partition-tolerance tradeoff',
      'PACELC latency-consistency spectrum',
      'O(N) message complexity per view',
      'bounded clock drift skew',
      'linearizability external consistency',
    ],
    flaws: [
      'split-brain dual leader mutation',
      'stale lease lock during GC pause',
      'Byzantine equivocation below 3f+1',
      'thundering herd synchronized retry storm',
      'clock regression breaking LWW timestamps',
      'silent network partition stale reads',
    ],
  },
  'Web & API Security': {
    concepts: [
      'Content Security Policy (CSP) nonce enforcement',
      'OAuth 2.1 PKCE authorization code flow',
      'SameSite=Strict CSRF defense',
      'JWT EdDSA asymmetric verification',
      'HTTP Strict Transport Security preload',
      'Server-Side Request Forgery (SSRF) egress lock',
      'DOMPurify context-aware XSS sanitization',
      'Subresource Integrity (SRI) digest pinning',
      'CORS preflight origin allowlisting',
      'Rate-limiting token bucket middleware',
    ],
    protocols: ['OAuth 2.1', 'OIDC', 'WebAuthn FIDO2', 'HTTP/3', 'REST JSON', 'GraphQL'],
    mechanisms: [
      'S256 code_challenge verification',
      'constant-time HMAC webhook check',
      'prototype pollution Object.freeze guard',
      'canonical path traversal normalization',
      'strict schema allowlist validation',
      'short-lived rotating refresh tokens',
    ],
    metrics: [
      'zero reflected script execution',
      '128-bit CSPRNG CSRF state entropy',
      'O(1) sliding window rate counter',
      'strict TLS 1.3 cipher suite',
      'sub-5ms middleware auth overhead',
      '100% input schema rejection on malformed JSON',
    ],
    flaws: [
      'JWT alg=none signature bypass',
      'open redirect chaining to OAuth token theft',
      'blind SSRF to cloud metadata 169.254.169.254',
      'JSON prototype pollution via __proto__',
      'IDOR broken object-level authorization',
      'CORS wildcard with credentials reflection',
    ],
  },
  'Computer Architecture': {
    concepts: [
      'Out-of-Order Tomasulo reservation stations',
      'MESI cache coherence protocol',
      'Branch Target Buffer (BTB) prediction',
      'RISC-V 5-stage pipeline forwarding',
      'Hardware AES-NI / SHA-NI instructions',
      'NUMA interconnect memory locality',
      'Virtual memory 4-level radix page walk',
      'Hardware Security Module (HSM) enclave',
      'SIMD AVX-512 vectorized execution',
      'DMA IOMMU bus isolation',
    ],
    protocols: ['MESI/MOESI', 'PCIe Gen5', 'AXI4 bus', 'RISC-V ISA', 'x86-64 TSO', 'ARM TrustZone'],
    mechanisms: [
      'store-to-load forwarding',
      'write-invalidate snooping',
      'branch misprediction pipeline flush',
      'hardware random RDRAND/RDSEED conditioning',
      'cache line 64-byte alignment',
      'memory fence MFENCE barrier',
    ],
    metrics: [
      'IPC instructions per cycle',
      'L1/L2/L3 cache miss penalty',
      'Amdahl parallel speedup limit',
      '98% branch prediction accuracy',
      '64-byte cache line false sharing',
      'cycle-accurate power-delay product',
    ],
    flaws: [
      'Spectre v1 bounds-check bypass',
      'Prime+Probe L3 cache timing leak',
      'Rowhammer bit-flip privilege escalation',
      'false sharing across multicore cache lines',
      'DMA physical memory scraping without IOMMU',
      'pipeline structural hazard stall',
    ],
  },
  'Data Structures': {
    concepts: [
      'Red-Black balanced search tree',
      'Skip List probabilistic layering',
      'Min-Max double-ended priority heap',
      'Trie prefix compression (Radix tree)',
      'Fenwick Binary Indexed Tree',
      'Segment Tree lazy propagation',
      'Disjoint Set Union (DSU)',
      'Count-Min Sketch frequency estimation',
      'HyperLogLog cardinality estimator',
      'Robin Hood open-addressing hash table',
    ],
    protocols: ['Persistent immutable', 'Lock-free CAS', 'Cache-oblivious', 'External memory B-tree', 'Succinct bitvector', 'Suffix Automaton'],
    mechanisms: [
      'left-right tree rotation invariants',
      'backward-shift deletion in open addressing',
      'heavy-light tree decomposition',
      'lazy tag pushdown propagation',
      'bitwise lowest-set-bit x & -x indexing',
      'amortized array doubling',
    ],
    metrics: [
      'O(log N) guaranteed worst-case height',
      'O(1) amortized push/pop',
      'epsilon-delta Count-Min error bound',
      'O(N) space linear suffix array',
      '90% load factor without clustering',
      'cache-line spatial locality',
    ],
    flaws: [
      'degenerate O(N) BST on sorted inserts',
      'tombstone accumulation slowing linear probing',
      'concurrent ABA hazard in lock-free stacks',
      'missing rebalance after node deletion',
      'hash flooding DoS on predictable seeds',
      'excessive pointer chasing killing L1 cache',
    ],
  },
  'Software Engineering': {
    concepts: [
      'Threat Modeling with STRIDE methodology',
      'Reproducible SLSA Level 3 builds',
      'Property-based fuzz testing',
      'Dependency SBOM attestation',
      'Hexagonal ports-and-adapters architecture',
      'Static taint-flow analysis (SAST)',
      'Mutation testing branch coverage',
      'Fail-closed security boundary design',
      'Immutable infrastructure deployments',
      'Zero-downtime blue-green canary rollout',
    ],
    protocols: ['SLSA provenance', 'CycloneDX SBOM', 'SemVer 2.0', 'OpenTelemetry', 'Conventional Commits', 'OWASP ASVS'],
    mechanisms: [
      'defense-in-depth input validation',
      'deterministic lockfile integrity hashing',
      'automated regression fuzz corpus',
      'least-privilege capability injection',
      'circuit-breaker graceful degradation',
      'tamper-evident audit event emission',
    ],
    metrics: [
      '95% branch and mutation score',
      'Mean Time to Detect (MTTD)',
      'zero critical CVSS >= 7.0',
      '100% deterministic artifact hash match',
      'cyclomatic complexity <= 10',
      'four-nines SLA availability',
    ],
    flaws: [
      'fail-open exception handler bypassing auth',
      'hardcoded secrets committed in git history',
      'dependency confusion on internal packages',
      'tight coupling preventing mock isolation',
      'silent error swallowing hiding integrity faults',
      'unbounded memory growth in long-lived workers',
    ],
  },
};

const SETTER_INSTITUTIONS = [
  'IISc Security Lab',
  'IIT Madras Crypto Group',
  'NITK Systems Division',
  'IIIT-H InfoSec Center',
  'BITS Pilani Cyber Wing',
  'MVJ Research Directorate',
  'ISI Kolkata Cryptology Unit',
  'TIFR Theory & Security',
];

const ENVIRONMENTS = [
  'air-gapped examination terminal',
  'multi-region cloud cluster',
  'constrained IoT gateway',
  'hardware security enclave',
  'distributed consensus quorum',
  'zero-trust enterprise mesh',
  'high-throughput edge proxy',
  'kernel sandbox container',
  'mission-critical storage node',
  'federated identity broker',
];

const STEM_PATTERNS = [
  (t: TopicSeedTemplate, n: number, topic: TopicName) => {
    const c = t.concepts[n % t.concepts.length];
    const p = t.protocols[Math.floor(n / 10) % t.protocols.length];
    const m = t.mechanisms[(n + Math.floor(n / 10)) % t.mechanisms.length];
    const f = t.flaws[(n * 5 + 1) % t.flaws.length];
    const env = ENVIRONMENTS[n % ENVIRONMENTS.length];
    return `[${topic}] On a ${env} running ${p}, when hardening ${c}, which property ensures ${m} while preventing ${f}?`;
  },
  (t: TopicSeedTemplate, n: number, topic: TopicName) => {
    const c = t.concepts[n % t.concepts.length];
    const met = t.metrics[Math.floor(n / 10) % t.metrics.length];
    const m = t.mechanisms[(n * 5 + 2) % t.mechanisms.length];
    const env = ENVIRONMENTS[(n + 3) % ENVIRONMENTS.length];
    return `[${topic}] A ${env} deploys ${c} to guarantee ${met}. What failure occurs if ${m} is omitted during peak adversarial load?`;
  },
  (t: TopicSeedTemplate, n: number, topic: TopicName) => {
    const p = t.protocols[Math.floor(n / 10) % t.protocols.length];
    const m = t.mechanisms[n % t.mechanisms.length];
    const f = t.flaws[(n + 2) % t.flaws.length];
    const env = ENVIRONMENTS[(n + 5) % ENVIRONMENTS.length];
    return `[${topic}] Inside a ${env} using ${p}, why is ${m} strictly required over naive buffering to mitigate ${f}?`;
  },
  (t: TopicSeedTemplate, n: number, topic: TopicName) => {
    const c1 = t.concepts[n % t.concepts.length];
    const c2 = t.concepts[(n + 3) % t.concepts.length];
    const met = t.metrics[Math.floor(n / 10) % t.metrics.length];
    const env = ENVIRONMENTS[(n + 7) % ENVIRONMENTS.length];
    return `[${topic}] Evaluate a ${env} combining ${c1} with ${c2}. Which invariant preserves ${met} against active tampering?`;
  },
  (t: TopicSeedTemplate, n: number, topic: TopicName) => {
    const p = t.protocols[Math.floor(n / 10) % t.protocols.length];
    const f = t.flaws[(n + 1) % t.flaws.length];
    const met = t.metrics[(n + 4) % t.metrics.length];
    const c = t.concepts[n % t.concepts.length];
    return `[${topic}] During an audit of ${c} over ${p}, analysts detect ${f}. Which fix restores ${met} without breaking forward compatibility?`;
  },
];

export interface QuestionBankState {
  topics: string[];
  syllabusSource: string;
  setters: QuestionSetter[];
  questions: QuestionItem[];
  byId: Map<string, QuestionItem>;
  byTopic: Map<number, QuestionItem[]>;
}

const ACADEMIC_STEM_PATTERNS = [
  (topic: string, concepts: string[], n: number) => {
    const c1 = concepts[n % concepts.length];
    const c2 = concepts[(n + 3) % concepts.length];
    const angle = [
      'primary cause and historical/theoretical significance',
      'defining principle and structural relationship',
      'key outcome and long-term impact',
      'core distinction compared to alternative frameworks',
      'fundamental prerequisite and sequence of events',
      'critical evaluation under standard examination criteria',
    ][Math.floor(n / 10) % 6];
    return `[${topic}] Examine ${c1} alongside ${c2}. Which statement accurately identifies the ${angle}?`;
  },
  (topic: string, concepts: string[], n: number) => {
    const c1 = concepts[n % concepts.length];
    const focus = [
      'earliest milestone or foundational origin',
      'main characteristic described in core syllabus texts',
      'most direct consequence observed in practice',
      'essential condition required for validity',
      'correct chronological or logical progression',
      'primary factor emphasized across standard references',
    ][Math.floor(n / 10) % 6];
    return `[${topic}] With reference to ${c1}, which option best represents the ${focus}?`;
  },
  (topic: string, concepts: string[], n: number) => {
    const c1 = concepts[n % concepts.length];
    const c2 = concepts[(n + 5) % concepts.length];
    return `[${topic}] Compare ${c1} and ${c2} within the syllabus framework of ${topic}. Which conclusion is factually accurate?`;
  },
  (topic: string, concepts: string[], n: number) => {
    const c1 = concepts[n % concepts.length];
    const variant = Math.floor(n / 10) + 1;
    return `[${topic}] (Assessment Case #${variant}) Which of the following accurately explains a core concept of ${c1}?`;
  },
  (topic: string, concepts: string[], n: number) => {
    const c1 = concepts[n % concepts.length];
    const c2 = concepts[(n + 2) % concepts.length];
    return `[${topic}] When reviewing ${c1} in connection with ${c2}, which statement holds true without exception?`;
  },
];

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

interface ImportedCsvQuestion {
  topicLabel: string;
  stem: string;
  options: [string, string, string, string];
  correctIndex: number;
}

function tryParseCsvQuestionBank(raw: string): {
  topics: string[];
  byTopicImported: Map<string, ImportedCsvQuestion[]>;
  totalImported: number;
} | null {
  const rows = parseCsvRows(raw);
  if (rows.length < 2) return null;

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const qCol = header.findIndex((h) => h === 'question' || h.includes('question') || h === 'stem');
  const optACol = header.findIndex((h) => h === 'option a' || h === 'a' || h === 'option_a' || h === 'opt_a');
  const optBCol = header.findIndex((h) => h === 'option b' || h === 'b' || h === 'option_b' || h === 'opt_b');
  const optCCol = header.findIndex((h) => h === 'option c' || h === 'c' || h === 'option_c' || h === 'opt_c');
  const optDCol = header.findIndex((h) => h === 'option d' || h === 'd' || h === 'option_d' || h === 'opt_d');
  if (qCol === -1 || optACol === -1 || optBCol === -1 || optCCol === -1 || optDCol === -1) {
    return null;
  }

  const chapterCol = header.findIndex((h) => h.includes('chapter') || h.includes('topic') || h.includes('module'));
  const subjectCol = header.findIndex((h) => h.includes('subject') || h.includes('course'));
  const ansCol = header.findIndex((h) => h === 'answer' || h.includes('ans') || h.includes('correct'));

  const imported: ImportedCsvQuestion[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const stem = (cols[qCol] ?? '').trim();
    const a = (cols[optACol] ?? '').trim();
    const b = (cols[optBCol] ?? '').trim();
    const c = (cols[optCCol] ?? '').trim();
    const d = (cols[optDCol] ?? '').trim();
    if (!stem || !a || !b || !c || !d) continue;

    const chapterVal = chapterCol >= 0 ? (cols[chapterCol] ?? '').trim() : '';
    const subjectVal = subjectCol >= 0 ? (cols[subjectCol] ?? '').trim() : '';
    const topicLabel =
      chapterVal && subjectVal && chapterVal.toLowerCase() !== subjectVal.toLowerCase()
        ? `${subjectVal}: ${chapterVal}`
        : chapterVal || subjectVal || 'General Assessment';

    let correctIndex = 0;
    if (ansCol >= 0) {
      const rawAns = (cols[ansCol] ?? '').trim().toUpperCase();
      if (rawAns === 'A' || rawAns === '1') correctIndex = 0;
      else if (rawAns === 'B' || rawAns === '2') correctIndex = 1;
      else if (rawAns === 'C' || rawAns === '3') correctIndex = 2;
      else if (rawAns === 'D' || rawAns === '4') correctIndex = 3;
      else {
        const optsLower = [a, b, c, d].map((x) => x.toLowerCase());
        const matchIdx = optsLower.indexOf(rawAns.toLowerCase());
        if (matchIdx >= 0) correctIndex = matchIdx;
      }
    }

    imported.push({
      topicLabel: topicLabel.slice(0, 64),
      stem,
      options: [a, b, c, d],
      correctIndex,
    });
  }

  if (imported.length === 0) return null;

  // Group into distinct topic labels and normalize to 10 topics
  const grouped = new Map<string, ImportedCsvQuestion[]>();
  for (const item of imported) {
    if (!grouped.has(item.topicLabel)) grouped.set(item.topicLabel, []);
    grouped.get(item.topicLabel)!.push(item);
  }

  const rawTopicNames = Array.from(grouped.keys());
  const finalTopics: string[] = [];
  const byTopicImported = new Map<string, ImportedCsvQuestion[]>();

  if (rawTopicNames.length >= 10) {
    for (let i = 0; i < 10; i++) {
      const name = rawTopicNames[i];
      finalTopics.push(name);
      byTopicImported.set(name, [...grouped.get(name)!]);
    }
    for (let i = 10; i < rawTopicNames.length; i++) {
      const targetName = finalTopics[i % 10];
      byTopicImported.get(targetName)!.push(...grouped.get(rawTopicNames[i])!);
    }
  } else {
    // Partition imported questions cleanly across 10 balanced topic slots
    for (let i = 0; i < 10; i++) {
      const baseName = rawTopicNames[i % rawTopicNames.length];
      const name =
        i < rawTopicNames.length
          ? baseName
          : `${baseName} (Set ${Math.floor(i / rawTopicNames.length) + 1})`;
      finalTopics.push(name);
      byTopicImported.set(name, []);
    }
    for (let i = 0; i < rawTopicNames.length; i++) {
      const sourceList = grouped.get(rawTopicNames[i])!;
      const matchingSlots = finalTopics.filter(
        (t) => t === rawTopicNames[i] || t.startsWith(`${rawTopicNames[i]} (Set `)
      );
      sourceList.forEach((q, idx) => {
        const slot = matchingSlots[idx % matchingSlots.length];
        byTopicImported.get(slot)!.push(q);
      });
    }
  }

  return {
    topics: finalTopics,
    byTopicImported,
    totalImported: imported.length,
  };
}

function isCyberTopic(title: string): boolean {
  return /(crypt|aes|rsa|cipher|hash|merkle|network|firewall|tls|kernel|os|security|auth|api|web|zero trust|shamir|schnorr|database|distributed)/i.test(
    title
  );
}

interface ParsedSyllabusData {
  topics: string[];
  templates: TopicSeedTemplate[];
  conceptsByTopic: string[][];
  importedByTopic: Map<string, ImportedCsvQuestion[]> | null;
  syllabusSource: string;
}

function buildTopicsFromSyllabus(syllabusText?: string): ParsedSyllabusData {
  const defaultTopicList = [...TOPICS];
  const raw = (syllabusText ?? '').trim();
  if (!raw) {
    return {
      topics: defaultTopicList,
      templates: defaultTopicList.map((t) => TOPIC_TEMPLATES[t]),
      conceptsByTopic: defaultTopicList.map((t) => TOPIC_TEMPLATES[t].concepts),
      importedByTopic: null,
      syllabusSource: 'Default Cybersecurity & CS Syllabus (10 Modules)',
    };
  }

  // 1. Check if uploaded content is a CSV question bank!
  const csvBank = tryParseCsvQuestionBank(raw);
  if (csvBank) {
    const conceptsByTopic = csvBank.topics.map((t) => {
      const items = csvBank.byTopicImported.get(t) ?? [];
      const words: string[] = [];
      for (const it of items) {
        const snippet = it.stem.replace(/[?:.]+$/, '').slice(0, 48);
        if (snippet && !words.includes(snippet)) words.push(snippet);
        if (words.length >= 10) break;
      }
      while (words.length < 10) {
        words.push(`${t} Concept ${words.length + 1}`);
      }
      return words;
    });
    return {
      topics: csvBank.topics,
      templates: csvBank.topics.map((_, idx) => ({
        concepts: conceptsByTopic[idx],
        protocols: [],
        mechanisms: [],
        metrics: [],
        flaws: [],
      })),
      conceptsByTopic,
      importedByTopic: csvBank.byTopicImported,
      syllabusSource: `Imported CSV Question Bank (${csvBank.totalImported} uploaded questions expanded to 3,000 across 10 topics)`,
    };
  }

  // 2. Otherwise parse as a Syllabus outline (modules/topics/subtopics)
  const lines = raw
    .split(/\r?\n+/)
    .map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim())
    .filter((l) => l.length >= 3);

  interface ParsedEntry {
    title: string;
    keywords: string[];
  }

  const parsed: ParsedEntry[] = lines.map((line) => {
    const cleaned = line
      .replace(/^(module|unit|chapter|topic|week|part)\s*\d*\s*[:\-–]?\s*/i, '')
      .trim();
    const parts = cleaned.split(/[:\-–—]/);
    const title = (parts[0] || cleaned).trim().slice(0, 64);
    const rest = parts.slice(1).join(' ');
    const keywords = (rest || cleaned)
      .split(/[,;/|]+/)
      .map((k) => k.trim())
      .filter((k) => k.length >= 2);
    return { title: title || line.slice(0, 50), keywords };
  });

  const finalEntries: ParsedEntry[] = [];
  if (parsed.length >= 10) {
    for (let i = 0; i < 10; i++) {
      finalEntries.push({ ...parsed[i], keywords: [...parsed[i].keywords] });
    }
    for (let i = 10; i < parsed.length; i++) {
      const target = finalEntries[i % 10];
      target.keywords.push(parsed[i].title, ...parsed[i].keywords);
    }
  } else if (parsed.length > 0) {
    for (let i = 0; i < 10; i++) {
      const base = parsed[i % parsed.length];
      const suffix =
        i < parsed.length ? '' : ` (Part ${Math.floor(i / parsed.length) + 1})`;
      finalEntries.push({
        title: `${base.title}${suffix}`,
        keywords: [...base.keywords],
      });
    }
  } else {
    return {
      topics: defaultTopicList,
      templates: defaultTopicList.map((t) => TOPIC_TEMPLATES[t]),
      conceptsByTopic: defaultTopicList.map((t) => TOPIC_TEMPLATES[t].concepts),
      importedByTopic: null,
      syllabusSource: 'Default Cybersecurity & CS Syllabus (10 Modules)',
    };
  }

  const topics = finalEntries.map((e) => e.title);
  const conceptsByTopic: string[][] = [];
  const templates: TopicSeedTemplate[] = finalEntries.map((e, idx) => {
    const fallbackTpl = TOPIC_TEMPLATES[defaultTopicList[idx]];
    const concepts: string[] = [];
    for (const kw of e.keywords) {
      if (!concepts.includes(kw)) concepts.push(kw);
    }
    const suffixes = [
      'core principles',
      'key definitions',
      'fundamental mechanisms',
      'historical/analytical context',
      'practical applications',
      'comparative evaluation',
      'verification criteria',
      'structural properties',
      'edge cases & limitations',
      'synthesis & review',
    ];
    let sIdx = 0;
    while (concepts.length < 10) {
      const kw = e.keywords[sIdx % Math.max(1, e.keywords.length)] || e.title;
      concepts.push(`${kw} — ${suffixes[sIdx % suffixes.length]}`);
      sIdx++;
    }
    conceptsByTopic.push(concepts.slice(0, 10));
    return {
      concepts: concepts.slice(0, 10),
      protocols: fallbackTpl.protocols,
      mechanisms: fallbackTpl.mechanisms,
      metrics: fallbackTpl.metrics,
      flaws: fallbackTpl.flaws,
    };
  });

  return {
    topics,
    templates,
    conceptsByTopic,
    importedByTopic: null,
    syllabusSource: `Uploaded Syllabus (${parsed.length} input topics → 10 balanced exam modules)`,
  };
}

function deterministicRng(seedStr: string): () => number {
  let state = BigInt('0x' + sha256Hex(seedStr).slice(0, 16));
  return () => {
    // SplitMix64
    state = (state + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
    z = z ^ (z >> 31n);
    return Number(z & 0xffffffffn) / 0x100000000;
  };
}

export function buildQuestionBank(
  seed = 'GHOST-PAPER-2026',
  syllabusText?: string
): QuestionBankState {
  const rng = deterministicRng(
    seed + (syllabusText ? sha256Hex(syllabusText).slice(0, 8) : '')
  );
  const {
    topics,
    templates,
    conceptsByTopic,
    importedByTopic,
    syllabusSource,
  } = buildTopicsFromSyllabus(syllabusText);

  // 1. Create 40 Setters with real Ed25519 signing keys
  const setters: QuestionSetter[] = [];
  for (let s = 0; s < FIXED_CONDITIONS.TOTAL_SETTERS; s++) {
    const kp = generateEd25519Keypair();
    setters.push({
      setterId: `SET-${String(s + 1).padStart(2, '0')}`,
      name: `Prof. Setter ${String(s + 1).padStart(2, '0')}`,
      institution: SETTER_INSTITUTIONS[s % SETTER_INSTITUTIONS.length],
      ed25519PublicKeyPem: kp.publicKeyPem,
      ed25519PrivateKeyPem: kp.privateKeyPem,
      fingerprint: kp.fingerprint,
      itemCount: 0,
    });
  }

  // 2. Assign each of the 40 setters exactly 75 items across the 10 topics (sum = 3,000),
  //    such that every topic receives exactly 300 items!
  const questions: QuestionItem[] = [];
  const byId = new Map<string, QuestionItem>();
  const byTopic = new Map<number, QuestionItem[]>();
  for (let t = 0; t < FIXED_CONDITIONS.TOTAL_TOPICS; t++) {
    byTopic.set(t, []);
  }

  let qCounter = 1;
  for (let topicIdx = 0; topicIdx < FIXED_CONDITIONS.TOTAL_TOPICS; topicIdx++) {
    const topicName = topics[topicIdx];
    const tpl = templates[topicIdx];
    const concepts = conceptsByTopic[topicIdx];
    const importedList = importedByTopic?.get(topicName) ?? [];
    const useCyberTemplates = !importedByTopic && isCyberTopic(topicName);
    let topicLocalIdx = 0;

    for (let s = 0; s < FIXED_CONDITIONS.TOTAL_SETTERS; s++) {
      const shifted = (s + topicIdx * 4) % FIXED_CONDITIONS.TOTAL_SETTERS;
      const countForSetterInTopic = shifted < 20 ? 8 : 7;
      const setter = setters[s];

      for (let k = 0; k < countForSetterInTopic; k++) {
        const tierRoll = topicLocalIdx % 3;
        let tier: DifficultyTier;
        let difficulty: number;
        if (tierRoll === 0) {
          tier = 'Easy';
          difficulty = Number((0.25 + rng() * 0.15).toFixed(2));
        } else if (tierRoll === 1) {
          tier = 'Medium';
          difficulty = Number((0.46 + rng() * 0.18).toFixed(2));
        } else {
          tier = 'Hard';
          difficulty = Number((0.71 + rng() * 0.19).toFixed(2));
        }

        const questionId = `Q-${String(qCounter).padStart(4, '0')}`;
        let stem: string;
        let options: [string, string, string, string];
        let correctIdx: number;

        if (topicLocalIdx < importedList.length) {
          // Use exact real uploaded CSV question, options, and answer!
          const imp = importedList[topicLocalIdx];
          stem = `[${topicName}] ${imp.stem} (Ref #${questionId})`;
          options = [...imp.options] as [string, string, string, string];
          correctIdx = imp.correctIndex;
        } else if (importedList.length > 0 && topicLocalIdx < importedList.length * 4) {
          // Generate clean practice variations referencing the real imported questions
          const imp = importedList[topicLocalIdx % importedList.length];
          const variantNum = Math.floor(topicLocalIdx / importedList.length) + 1;
          stem = `[${topicName}] (Practice Variant ${variantNum}) ${imp.stem} (Ref #${questionId})`;
          options = [...imp.options] as [string, string, string, string];
          correctIdx = imp.correctIndex;
        } else if (useCyberTemplates) {
          const patternIdx = topicLocalIdx % STEM_PATTERNS.length;
          const subIdx = Math.floor(topicLocalIdx / STEM_PATTERNS.length);
          const idxSeed = topicLocalIdx + s * 13 + k * 7;
          stem = `${STEM_PATTERNS[patternIdx](tpl, subIdx, topicName)} (Ref #${questionId})`;

          const correctOpt = `Enforce ${tpl.mechanisms[idxSeed % tpl.mechanisms.length]} to uphold ${tpl.metrics[idxSeed % tpl.metrics.length]}`;
          const dist1 = `Bypass ${tpl.concepts[(idxSeed + 1) % tpl.concepts.length]} to minimize header size regardless of ${tpl.flaws[(idxSeed + 1) % tpl.flaws.length]}`;
          const dist2 = `Rely solely on ${tpl.protocols[(idxSeed + 2) % tpl.protocols.length]} defaults without ${tpl.mechanisms[(idxSeed + 3) % tpl.mechanisms.length]}`;
          const dist3 = `Accept ${tpl.flaws[(idxSeed + 4) % tpl.flaws.length]} as bounded noise under ${tpl.concepts[(idxSeed + 5) % tpl.concepts.length]}`;
          const rawOpts = [correctOpt, dist1, dist2, dist3];
          correctIdx = Math.floor(rng() * 4);
          if (correctIdx !== 0) {
            [rawOpts[0], rawOpts[correctIdx]] = [rawOpts[correctIdx], rawOpts[0]];
          }
          options = rawOpts as [string, string, string, string];
        } else {
          // Clean domain-neutral academic question template
          const patternIdx = topicLocalIdx % ACADEMIC_STEM_PATTERNS.length;
          const subIdx = Math.floor(topicLocalIdx / ACADEMIC_STEM_PATTERNS.length);
          const cFocus = concepts[subIdx % concepts.length];
          stem = `${ACADEMIC_STEM_PATTERNS[patternIdx](topicName, concepts, subIdx)} (Ref #${questionId})`;

          const correctOpt = `Accurately applies the core principle of ${cFocus} within ${topicName}`;
          const dist1 = `Misinterprets ${cFocus} by reversing its primary cause and effect`;
          const dist2 = `Omits key evidence required when evaluating ${cFocus}`;
          const dist3 = `Confuses ${cFocus} with an unrelated concept outside ${topicName}`;
          const rawOpts = [correctOpt, dist1, dist2, dist3];
          correctIdx = Math.floor(rng() * 4);
          if (correctIdx !== 0) {
            [rawOpts[0], rawOpts[correctIdx]] = [rawOpts[correctIdx], rawOpts[0]];
          }
          options = rawOpts as [string, string, string, string];
        }

        const canonicalPayload = JSON.stringify({
          questionId,
          topic: topicName,
          setterId: setter.setterId,
          difficulty,
          stem,
          options,
          correctIdx,
        });
        const contentHash = sha256Hex(canonicalPayload);
        const setterSignatureHex = ed25519Sign(
          setter.ed25519PrivateKeyPem,
          contentHash
        );

        const item: QuestionItem = {
          questionId,
          topicIndex: topicIdx,
          topic: topicName,
          setterId: setter.setterId,
          difficulty,
          tier,
          marks: 1,
          stem,
          options,
          correctIndex: correctIdx,
          contentHash,
          setterSignatureHex,
        };

        questions.push(item);
        byId.set(questionId, item);
        byTopic.get(topicIdx)!.push(item);
        setter.itemCount++;
        qCounter++;
        topicLocalIdx++;
      }
    }
  }

  return { topics, syllabusSource, setters, questions, byId, byTopic };
}

export function randomNonceHex(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('hex');
}
