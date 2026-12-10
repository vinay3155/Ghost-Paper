import crypto from 'node:crypto';

// ============================================================================
// 1. Hashing & Symmetric Authenticated Encryption (AES-256-GCM + HKDF)
// ============================================================================

export function sha256(data: Buffer | string): Buffer {
  return crypto.createHash('sha256').update(data).digest();
}

export function sha256Hex(data: Buffer | string): string {
  return sha256(data).toString('hex');
}

export function hmacSha256(key: Buffer | string, data: Buffer | string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

export function hkdfSha256(
  ikm: Buffer,
  salt: Buffer | string,
  info: Buffer | string,
  length = 32
): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, length));
}

export interface AesGcmCiphertext {
  ivHex: string;
  ciphertextHex: string;
  authTagHex: string;
}

export function aesGcmEncrypt(
  key32: Buffer,
  plaintext: Buffer,
  aad?: Buffer | string
): AesGcmCiphertext {
  if (key32.length !== 32) {
    throw new Error(`AES-256-GCM requires a 32-byte key, got ${key32.length}`);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key32, iv);
  if (aad !== undefined) {
    cipher.setAAD(typeof aad === 'string' ? Buffer.from(aad, 'utf8') : aad);
  }
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ivHex: iv.toString('hex'),
    ciphertextHex: ciphertext.toString('hex'),
    authTagHex: authTag.toString('hex'),
  };
}

export function aesGcmDecrypt(
  key32: Buffer,
  bundle: AesGcmCiphertext,
  aad?: Buffer | string
): Buffer {
  if (key32.length !== 32) {
    throw new Error(`AES-256-GCM requires a 32-byte key, got ${key32.length}`);
  }
  const iv = Buffer.from(bundle.ivHex, 'hex');
  const ciphertext = Buffer.from(bundle.ciphertextHex, 'hex');
  const authTag = Buffer.from(bundle.authTagHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key32, iv);
  if (aad !== undefined) {
    decipher.setAAD(typeof aad === 'string' ? Buffer.from(aad, 'utf8') : aad);
  }
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// ============================================================================
// 2. X25519 Key Agreement & Ed25519 Digital Signatures
// ============================================================================

export interface KeyPairPem {
  publicKeyPem: string;
  privateKeyPem: string;
  fingerprint: string;
}

export function generateX25519Keypair(): KeyPairPem {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    fingerprint: sha256Hex(publicKey).slice(0, 16),
  };
}

export function x25519SharedSecret(privateKeyPem: string, peerPublicKeyPem: string): Buffer {
  const priv = crypto.createPrivateKey(privateKeyPem);
  const pub = crypto.createPublicKey(peerPublicKeyPem);
  return crypto.diffieHellman({ privateKey: priv, publicKey: pub });
}

export function generateEd25519Keypair(): KeyPairPem {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    fingerprint: sha256Hex(publicKey).slice(0, 16),
  };
}

export function ed25519Sign(privateKeyPem: string, data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return crypto.sign(null, buf, privateKeyPem).toString('hex');
}

export function ed25519Verify(
  publicKeyPem: string,
  data: Buffer | string,
  signatureHex: string
): boolean {
  try {
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
    const sig = Buffer.from(signatureHex, 'hex');
    return crypto.verify(null, buf, publicKeyPem, sig);
  } catch {
    return false;
  }
}

// ============================================================================
// 3. Shamir's Secret Sharing over GF(256) (AES polynomial 0x11B)
// ============================================================================

function gfMul(a: number, b: number): number {
  let p = 0;
  let aa = a;
  let bb = b;
  for (let i = 0; i < 8; i++) {
    if (bb & 1) p ^= aa;
    const hi = aa & 0x80;
    aa = (aa << 1) & 0xff;
    if (hi) aa ^= 0x1b;
    bb >>= 1;
  }
  return p;
}

function gfPow(a: number, exp: number): number {
  let res = 1;
  let base = a;
  let e = exp;
  while (e > 0) {
    if (e & 1) res = gfMul(res, base);
    base = gfMul(base, base);
    e >>= 1;
  }
  return res;
}

function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error('Division by zero in GF(256)');
  if (a === 0) return 0;
  return gfMul(a, gfPow(b, 254));
}

export interface ShamirShare {
  index: number; // 1..255
  valueHex: string;
}

export function shamirSplit(
  secret: Buffer,
  threshold = 3,
  totalShares = 5
): ShamirShare[] {
  if (threshold < 2 || threshold > totalShares || totalShares > 255) {
    throw new Error('Invalid Shamir threshold parameters');
  }
  const shares: Uint8Array[] = Array.from(
    { length: totalShares },
    () => new Uint8Array(secret.length)
  );

  for (let byteIdx = 0; byteIdx < secret.length; byteIdx++) {
    // Polynomial f(x) = a0 + a1*x + ... + a_{k-1}*x^{k-1}, a0 = secret[byteIdx]
    const coeffs = new Uint8Array(threshold);
    coeffs[0] = secret[byteIdx];
    const randCoeffs = crypto.randomBytes(threshold - 1);
    for (let c = 1; c < threshold; c++) {
      coeffs[c] = randCoeffs[c - 1];
    }

    for (let sIdx = 0; sIdx < totalShares; sIdx++) {
      const x = sIdx + 1;
      let y = 0;
      // Horner's method in GF(256)
      for (let c = threshold - 1; c >= 0; c--) {
        y = gfMul(y, x) ^ coeffs[c];
      }
      shares[sIdx][byteIdx] = y;
    }
  }

  return shares.map((arr, idx) => ({
    index: idx + 1,
    valueHex: Buffer.from(arr).toString('hex'),
  }));
}

export function shamirCombine(shares: ShamirShare[]): Buffer {
  if (shares.length < 2) {
    throw new Error('At least 2 shares required for Lagrange interpolation');
  }
  const seen = new Set<number>();
  const decoded = shares.map((s) => {
    if (s.index < 1 || s.index > 255) {
      throw new Error(`Invalid share index: ${s.index}`);
    }
    if (seen.has(s.index)) {
      throw new Error(`Duplicate share index: ${s.index}`);
    }
    seen.add(s.index);
    return { x: s.index, bytes: Buffer.from(s.valueHex, 'hex') };
  });

  const len = decoded[0].bytes.length;
  for (const d of decoded) {
    if (d.bytes.length !== len) {
      throw new Error('Shamir share length mismatch');
    }
  }

  const out = Buffer.alloc(len);
  for (let byteIdx = 0; byteIdx < len; byteIdx++) {
    let acc = 0;
    for (let i = 0; i < decoded.length; i++) {
      const xi = decoded[i].x;
      const yi = decoded[i].bytes[byteIdx];
      let basis = 1;
      for (let j = 0; j < decoded.length; j++) {
        if (i === j) continue;
        const xj = decoded[j].x;
        // Lagrange basis at x=0 in char-2 field: xj / (xi ^ xj)
        basis = gfMul(basis, gfDiv(xj, xi ^ xj));
      }
      acc ^= gfMul(yi, basis);
    }
    out[byteIdx] = acc;
  }
  return out;
}

// ============================================================================
// 4. MuSig-Style k-of-n Schnorr Multi-Signature over secp256k1 (64-byte sig)
// ============================================================================

const SECP_P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const SECP_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const SECP_GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
const SECP_GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

export interface EcPoint {
  x: bigint;
  y: bigint;
}

function mod(a: bigint, m: bigint): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

function modInv(a: bigint, m: bigint): bigint {
  // Fermat's little theorem works because SECP_P and SECP_N are prime
  return modPow(a, m - 2n, m);
}

function pointAdd(p1: EcPoint | null, p2: EcPoint | null): EcPoint | null {
  if (!p1) return p2;
  if (!p2) return p1;
  if (p1.x === p2.x) {
    if (p1.y !== p2.y) return null;
    if (p1.y === 0n) return null;
    const slope = mod(3n * p1.x * p1.x * modInv(2n * p1.y, SECP_P), SECP_P);
    const rx = mod(slope * slope - 2n * p1.x, SECP_P);
    const ry = mod(slope * (p1.x - rx) - p1.y, SECP_P);
    return { x: rx, y: ry };
  }
  const slope = mod((p2.y - p1.y) * modInv(p2.x - p1.x, SECP_P), SECP_P);
  const rx = mod(slope * slope - p1.x - p2.x, SECP_P);
  const ry = mod(slope * (p1.x - rx) - p1.y, SECP_P);
  return { x: rx, y: ry };
}

function pointMul(k: bigint, pt: EcPoint = { x: SECP_GX, y: SECP_GY }): EcPoint | null {
  let scalar = mod(k, SECP_N);
  if (scalar === 0n) return null;
  let result: EcPoint | null = null;
  let addend: EcPoint | null = pt;
  while (scalar > 0n) {
    if (scalar & 1n) {
      result = pointAdd(result, addend);
    }
    addend = pointAdd(addend, addend);
    scalar >>= 1n;
  }
  return result;
}

function liftX(x: bigint): EcPoint | null {
  if (x < 0n || x >= SECP_P) return null;
  const c = mod(x * x * x + 7n, SECP_P);
  const y = modPow(c, (SECP_P + 1n) >> 2n, SECP_P);
  if (mod(y * y, SECP_P) !== c) return null;
  return { x, y: (y & 1n) === 0n ? y : SECP_P - y };
}

function bigIntTo32Bytes(val: bigint): Buffer {
  return Buffer.from(val.toString(16).padStart(64, '0'), 'hex');
}

function bytesToBigInt(buf: Buffer): bigint {
  return BigInt('0x' + buf.toString('hex'));
}

function taggedHash(tag: string, data: Buffer): bigint {
  const tagHash = sha256(tag);
  return bytesToBigInt(sha256(Buffer.concat([tagHash, tagHash, data])));
}

export interface SchnorrKeypair {
  secretKeyHex: string; // 32 bytes
  publicKeyXHex: string; // 32 bytes (compressed even-Y or full x/y stored for aggregation)
  publicKeyCompressedHex: string; // 33 bytes
}

export function generateSchnorrKeypair(): SchnorrKeypair {
  let sk = 0n;
  let pt: EcPoint | null = null;
  while (sk === 0n || sk >= SECP_N || !pt) {
    sk = bytesToBigInt(crypto.randomBytes(32));
    if (sk > 0n && sk < SECP_N) {
      pt = pointMul(sk);
    }
  }
  const prefix = (pt.y & 1n) === 0n ? '02' : '03';
  return {
    secretKeyHex: bigIntTo32Bytes(sk).toString('hex'),
    publicKeyXHex: bigIntTo32Bytes(pt.x).toString('hex'),
    publicKeyCompressedHex: prefix + bigIntTo32Bytes(pt.x).toString('hex'),
  };
}

function decompressPoint(compressedHex: string): EcPoint {
  const buf = Buffer.from(compressedHex, 'hex');
  if (buf.length !== 33) throw new Error('Expected 33-byte compressed pubkey');
  const prefix = buf[0];
  const x = bytesToBigInt(buf.subarray(1));
  const evenPt = liftX(x);
  if (!evenPt) throw new Error('Point not on secp256k1');
  if (prefix === 0x02) return evenPt;
  if (prefix === 0x03) return { x: evenPt.x, y: SECP_P - evenPt.y };
  throw new Error('Invalid compressed point prefix');
}

function computeMuSigKeyCoeffs(allCompressedPubkeys: string[]): bigint[] {
  const lBuf = sha256(
    Buffer.concat(allCompressedPubkeys.map((pk) => Buffer.from(pk, 'hex')))
  );
  return allCompressedPubkeys.map((pk) =>
    mod(
      taggedHash(
        'GhostPaper/MuSigKeyAgg',
        Buffer.concat([lBuf, Buffer.from(pk, 'hex')])
      ),
      SECP_N
    )
  );
}

export function computeQuorumAggPubkey(
  allTrusteeCompressedPubkeys: string[],
  trusteeMask: number
): EcPoint {
  const coeffs = computeMuSigKeyCoeffs(allTrusteeCompressedPubkeys);
  let agg: EcPoint | null = null;
  for (let i = 0; i < allTrusteeCompressedPubkeys.length; i++) {
    if ((trusteeMask & (1 << i)) === 0) continue;
    const pt = decompressPoint(allTrusteeCompressedPubkeys[i]);
    const weighted = pointMul(coeffs[i], pt);
    agg = pointAdd(agg, weighted);
  }
  if (!agg) throw new Error('Empty quorum public key');
  return agg;
}

/**
 * Produces an aggregated 64-byte MuSig-style Schnorr signature from the
 * participating trustees (selected via trusteeMask).
 */
export function signSchnorrQuorum(
  allTrusteeCompressedPubkeys: string[],
  signerSecretKeysByIndex: Map<number, string>,
  trusteeMask: number,
  message: Buffer
): Buffer {
  const coeffs = computeMuSigKeyCoeffs(allTrusteeCompressedPubkeys);
  const nonces = new Map<number, { r: bigint; R: EcPoint }>();
  let aggR: EcPoint | null = null;

  for (let i = 0; i < allTrusteeCompressedPubkeys.length; i++) {
    if ((trusteeMask & (1 << i)) === 0) continue;
    const skHex = signerSecretKeysByIndex.get(i);
    if (!skHex) throw new Error(`Missing secret key for trustee index ${i}`);
    // Deterministic hedge + random nonce
    const r = mod(
      bytesToBigInt(
        sha256(
          Buffer.concat([
            Buffer.from(skHex, 'hex'),
            message,
            crypto.randomBytes(32),
          ])
        )
      ),
      SECP_N
    );
    if (r === 0n) throw new Error('Zero nonce generated');
    const R = pointMul(r);
    if (!R) throw new Error('Invalid nonce point');
    nonces.set(i, { r, R });
    aggR = pointAdd(aggR, R);
  }

  if (!aggR) throw new Error('No signers in quorum');

  const aggQ = computeQuorumAggPubkey(allTrusteeCompressedPubkeys, trusteeMask);
  const rParity = (aggR.y & 1n) === 0n ? 1n : -1n;
  const qParity = (aggQ.y & 1n) === 0n ? 1n : -1n;

  const rxBuf = bigIntTo32Bytes(aggR.x);
  const qxBuf = bigIntTo32Bytes(aggQ.x);
  const e = mod(
    taggedHash('GhostPaper/Schnorr', Buffer.concat([rxBuf, qxBuf, message])),
    SECP_N
  );

  let s = 0n;
  for (let i = 0; i < allTrusteeCompressedPubkeys.length; i++) {
    if ((trusteeMask & (1 << i)) === 0) continue;
    const sk = BigInt('0x' + signerSecretKeysByIndex.get(i)!);
    const { r } = nonces.get(i)!;
    const si = mod(rParity * r + e * qParity * coeffs[i] * sk, SECP_N);
    s = mod(s + si, SECP_N);
  }

  return Buffer.concat([rxBuf, bigIntTo32Bytes(s)]); // exact 64 bytes
}

export function verifySchnorrQuorum(
  allTrusteeCompressedPubkeys: string[],
  trusteeMask: number,
  message: Buffer,
  signature64: Buffer
): boolean {
  try {
    if (signature64.length !== 64) return false;
    const rx = bytesToBigInt(signature64.subarray(0, 32));
    const s = bytesToBigInt(signature64.subarray(32, 64));
    if (rx >= SECP_P || s >= SECP_N) return false;

    const R = liftX(rx);
    if (!R) return false;

    const aggQ = computeQuorumAggPubkey(allTrusteeCompressedPubkeys, trusteeMask);
    const qEven: EcPoint =
      (aggQ.y & 1n) === 0n ? aggQ : { x: aggQ.x, y: SECP_P - aggQ.y };

    const e = mod(
      taggedHash(
        'GhostPaper/Schnorr',
        Buffer.concat([
          bigIntTo32Bytes(rx),
          bigIntTo32Bytes(qEven.x),
          message,
        ])
      ),
      SECP_N
    );

    const sG = pointMul(s);
    const eQ = pointMul(e, qEven);
    if (!eQ) return false;
    const negEQ: EcPoint = { x: eQ.x, y: SECP_P - eQ.y };
    const lhs = pointAdd(sG, negEQ);
    if (!lhs) return false;

    return lhs.x === R.x && lhs.y === R.y;
  } catch {
    return false;
  }
}

// ============================================================================
// 5. Time-Lock Sequential Hash Chain (VDF-style Sequential Work)
// ============================================================================

export interface TimeLockResult {
  seedHex: string;
  iterations: number;
  outputHex: string;
  elapsedMs: number;
  checkpoints: Array<{ step: number; hashHex: string }>;
}

export function computeTimeLockChain(
  seedHex: string,
  iterations = 100_000
): TimeLockResult {
  const start = performance.now();
  let cur: Buffer = Buffer.from(seedHex, 'hex');
  const checkpoints: Array<{ step: number; hashHex: string }> = [
    { step: 0, hashHex: cur.toString('hex') },
  ];
  const stepInterval = Math.max(1, Math.floor(iterations / 5));

  for (let i = 1; i <= iterations; i++) {
    cur = sha256(cur);
    if (i % stepInterval === 0 || i === iterations) {
      checkpoints.push({ step: i, hashHex: cur.toString('hex') });
    }
  }

  return {
    seedHex,
    iterations,
    outputHex: cur.toString('hex'),
    elapsedMs: Number((performance.now() - start).toFixed(2)),
    checkpoints,
  };
}

// ============================================================================
// 6. RFC 6962 Domain-Separated Binary Merkle Tree
// ============================================================================

export interface MerkleProofStep {
  position: 'left' | 'right';
  hash: string;
}

export interface MerkleTree {
  root: string;
  leafCount: number;
  layers: string[][];
}

export function hashMerkleLeaf(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return sha256Hex(Buffer.concat([Buffer.from([0x00]), buf]));
}

function hashMerkleNode(leftHex: string, rightHex: string): string {
  return sha256Hex(
    Buffer.concat([
      Buffer.from([0x01]),
      Buffer.from(leftHex, 'hex'),
      Buffer.from(rightHex, 'hex'),
    ])
  );
}

export function buildMerkleTree(leafHashes: string[]): MerkleTree {
  if (leafHashes.length === 0) {
    throw new Error('Cannot build Merkle tree with 0 leaves');
  }
  const layers: string[][] = [leafHashes.slice()];
  let current = layers[0];

  while (current.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const left = current[i];
      const right = i + 1 < current.length ? current[i + 1] : current[i];
      next.push(hashMerkleNode(left, right));
    }
    layers.push(next);
    current = next;
  }

  return {
    root: current[0],
    leafCount: leafHashes.length,
    layers,
  };
}

export function getMerkleProof(tree: MerkleTree, leafIndex: number): MerkleProofStep[] {
  if (leafIndex < 0 || leafIndex >= tree.leafCount) {
    throw new Error(`Leaf index ${leafIndex} out of bounds`);
  }
  const proof: MerkleProofStep[] = [];
  let idx = leafIndex;

  for (let layerIdx = 0; layerIdx < tree.layers.length - 1; layerIdx++) {
    const layer = tree.layers[layerIdx];
    const isRight = idx % 2 === 1;
    const siblingIdx = isRight ? idx - 1 : idx + 1;
    const siblingHash = siblingIdx < layer.length ? layer[siblingIdx] : layer[idx];
    proof.push({
      position: isRight ? 'left' : 'right',
      hash: siblingHash,
    });
    idx = Math.floor(idx / 2);
  }
  return proof;
}

export function verifyMerkleProof(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string
): boolean {
  let current = leafHash;
  for (const step of proof) {
    current =
      step.position === 'left'
        ? hashMerkleNode(step.hash, current)
        : hashMerkleNode(current, step.hash);
  }
  return current === expectedRoot;
}

export function popcount(mask: number): number {
  let m = mask >>> 0;
  let count = 0;
  while (m > 0) {
    count += m & 1;
    m >>>= 1;
  }
  return count;
}
