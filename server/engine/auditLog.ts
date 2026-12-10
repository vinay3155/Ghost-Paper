import {
  ed25519Sign,
  ed25519Verify,
  generateEd25519Keypair,
  sha256Hex,
  type KeyPairPem,
} from '../crypto/primitives.ts';
import type { AuditLogEntry } from './types.ts';

export class TamperEvidentAuditLedger {
  private readonly keypair: KeyPairPem;
  private entries: AuditLogEntry[] = [];

  constructor() {
    this.keypair = generateEd25519Keypair();
  }

  getPublicKeyPem(): string {
    return this.keypair.publicKeyPem;
  }

  getPublicKeyFingerprint(): string {
    return this.keypair.fingerprint;
  }

  append(eventType: string, actor: string, summary: string, payload: unknown): AuditLogEntry {
    const seq = this.entries.length + 1;
    const timestamp = new Date().toISOString();
    const prevHash =
      this.entries.length > 0
        ? this.entries[this.entries.length - 1].entryHash
        : '0'.repeat(64);
    const payloadHash = sha256Hex(JSON.stringify(payload ?? {}));
    const entryHash = sha256Hex(
      `${seq}|${timestamp}|${eventType}|${actor}|${summary}|${payloadHash}|${prevHash}`
    );
    const signatureHex = ed25519Sign(this.keypair.privateKeyPem, entryHash);

    const entry: AuditLogEntry = {
      seq,
      timestamp,
      eventType,
      actor,
      summary,
      payloadHash,
      prevHash,
      entryHash,
      signatureHex,
    };
    this.entries.push(entry);
    return entry;
  }

  getEntries(): AuditLogEntry[] {
    return [...this.entries];
  }

  verifyChain(): {
    valid: boolean;
    totalEntries: number;
    brokenAtSeq: number | null;
    reason: string | null;
  } {
    let expectedPrev = '0'.repeat(64);
    for (const entry of this.entries) {
      if (entry.prevHash !== expectedPrev) {
        return {
          valid: false,
          totalEntries: this.entries.length,
          brokenAtSeq: entry.seq,
          reason: `Hash chain break at seq #${entry.seq}: prevHash mismatch`,
        };
      }
      const recomputed = sha256Hex(
        `${entry.seq}|${entry.timestamp}|${entry.eventType}|${entry.actor}|${entry.summary}|${entry.payloadHash}|${entry.prevHash}`
      );
      if (recomputed !== entry.entryHash) {
        return {
          valid: false,
          totalEntries: this.entries.length,
          brokenAtSeq: entry.seq,
          reason: `Entry digest mismatch at seq #${entry.seq}`,
        };
      }
      if (!ed25519Verify(this.keypair.publicKeyPem, entry.entryHash, entry.signatureHex)) {
        return {
          valid: false,
          totalEntries: this.entries.length,
          brokenAtSeq: entry.seq,
          reason: `Ed25519 ledger signature invalid at seq #${entry.seq}`,
        };
      }
      expectedPrev = entry.entryHash;
    }
    return {
      valid: true,
      totalEntries: this.entries.length,
      brokenAtSeq: null,
      reason: null,
    };
  }
}
