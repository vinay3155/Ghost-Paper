# GHOST PAPER — Secure, Resilient & Traceable Examination Ecosystem

Built for **VERTECHX 14.0 (ASTRA 2026 — Cybersecurity 24-Hour Hackathon)**.

## Key Features
- **Role-Isolated Login Portals**:
  - **Sender Portal (`/sender`)**: Upload syllabus or CSV question bank, generate 3,000 verified questions across 10 topics (40 setters × 75 items), build 500 distinct difficulty-balanced 90-question papers (9/topic, max 6/setter), and encrypt packages with AES-256-GCM + X25519.
  - **Trustee Portal (`/trustee`)**: 5 Release Trustees (`TST-01`–`TST-05`) log in individually to approve release. Minimum **3 of 5** approvals trigger time-lock derivation and mint a compact **≤200-byte** release passkey routed exclusively to authorized receivers (hidden from trustees).
  - **Receiver Portal (`/receiver`)**: Online (400) and Offline (100 = 20%) exam centers log in (`CTR-001`–`CTR-500`), automatically receive the **164-byte** passkey once 3-of-5 trustees approve, verify MuSig Schnorr signatures & Merkle proofs, and decrypt their paper.
  - **Unauthorized Intercept View (`/unauthorized`)**: Demonstrates raw unreadable AES-256-GCM ciphertext in transit and Merkle assignment tamper detection.
  - **Leak Catcher (`/leaks`)**: Bayesian + option-order watermark attribution engine supporting partial, altered/OCR-noisy, ambiguous, two-center collusion, and fabricated leaks.

## Cryptographic Primitives
- **AES-256-GCM** with AAD binding (`centerId | paperId | merkleRoot | paperHash`)
- **X25519 ECDH + HKDF-SHA256** center key wrapping
- **3-of-5 Shamir's Secret Sharing** over `GF(256)` (`0x11B`)
- **3-of-5 MuSig-Style Schnorr Signature** over `secp256k1` (`64` bytes)
- **Sequential SHA-256 Time-Lock Chain** (`80,000` steps)
- **RFC 6962 Domain-Separated Merkle Tree + Ed25519** signatures

## Quick Start
```bash
npm install
npm run build
npm test
npm start
```
Open `http://localhost:3001` in your browser.
