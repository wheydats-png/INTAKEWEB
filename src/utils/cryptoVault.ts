import { BackupPayload } from '../types/bnis';

export const ENVELOPE_VERSION = 1;
export const PBKDF2_ITERATIONS = 310_000;
export const VAULT_BACKUP_FORMAT = 'BNIS-VAULT-V1';
const VERIFIER_PLAINTEXT = 'BNIS-INTAKE-DSWD12-VAULT-OK-V1';

export type VaultEncryptionMode = 'device-key' | 'passphrase-vault';

export interface EncryptedRecordEnvelope {
  id: string;
  __bnisEnc: 1;
  alg: 'AES-256-GCM';
  mode: VaultEncryptionMode;
  iv: string; // Base64 12-byte random IV
  ct: string; // Base64 ciphertext + 128-bit GCM auth tag
}

export interface VaultMetaRecord {
  id: 'vault-meta';
  mode: VaultEncryptionMode;
  passphraseEnabled: boolean;
  kdf?: 'PBKDF2-SHA256';
  iterations?: number;
  salt?: string;
  wrappedDekIv?: string;
  wrappedDekCt?: string;
  verifierIv?: string;
  verifierCt?: string;
  updatedAt: string;
}

export interface EncryptedBackupFile {
  app: 'BNIS Intake DSWD XII';
  format: 'BNIS-VAULT-V1';
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ct: string;
  exportedAt: string;
}

export interface VaultStatusInfo {
  encryptedAtRest: boolean;
  algorithm: 'AES-256-GCM';
  mode: VaultEncryptionMode;
  passphraseEnabled: boolean;
  locked: boolean;
  keyProtection: string;
  blindedIndexes: boolean;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function isWebCryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle);
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedRecordEnvelope {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  return (
    r.__bnisEnc === ENVELOPE_VERSION &&
    r.alg === 'AES-256-GCM' &&
    typeof r.id === 'string' &&
    typeof r.iv === 'string' &&
    typeof r.ct === 'string'
  );
}

/**
 * Generates a non-extractable 256-bit AES-GCM CryptoKey that IndexedDB can store
 * as an opaque native handle (raw key bytes cannot be exported via JavaScript or DevTools).
 */
export async function generateNonExtractableDeviceKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives a non-extractable 256-bit AES-GCM Key Encryption Key (KEK) from a user passphrase
 * using PBKDF2-SHA256 with 310,000 iterations and a random 128-bit salt.
 */
export async function deriveKekFromPassphrase(
  passphrase: string,
  saltBytes: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Creates a fresh 256-bit random Vault DEK, wraps it with a passphrase-derived KEK,
 * zeroes the raw key bytes from memory, and returns the non-extractable runtime DEK + metadata.
 */
export async function createPassphraseVault(
  passphrase: string
): Promise<{ dekKey: CryptoKey; meta: VaultMetaRecord }> {
  const rawDek = crypto.getRandomValues(new Uint8Array(32));
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const kek = await deriveKekFromPassphrase(passphrase, salt, PBKDF2_ITERATIONS);

    const wrapIv = crypto.getRandomValues(new Uint8Array(12));
    const wrappedBuf = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(wrapIv),
        additionalData: textEncoder.encode('BNIS-DEK-WRAP-V1'),
      },
      kek,
      toArrayBuffer(rawDek)
    );

    const dekKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawDek),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    const verifierIv = crypto.getRandomValues(new Uint8Array(12));
    const verifierBuf = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(verifierIv),
        additionalData: textEncoder.encode('BNIS-VERIFIER-V1'),
      },
      dekKey,
      textEncoder.encode(VERIFIER_PLAINTEXT)
    );

    const meta: VaultMetaRecord = {
      id: 'vault-meta',
      mode: 'passphrase-vault',
      passphraseEnabled: true,
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      wrappedDekIv: bytesToBase64(wrapIv),
      wrappedDekCt: bytesToBase64(new Uint8Array(wrappedBuf)),
      verifierIv: bytesToBase64(verifierIv),
      verifierCt: bytesToBase64(new Uint8Array(verifierBuf)),
      updatedAt: new Date().toISOString(),
    };

    return { dekKey, meta };
  } finally {
    rawDek.fill(0);
  }
}

/**
 * Unwraps the Vault DEK using the user's Master Passphrase. Returns null if the passphrase is wrong.
 */
export async function unlockPassphraseVault(
  passphrase: string,
  meta: VaultMetaRecord
): Promise<CryptoKey | null> {
  if (
    !meta.passphraseEnabled ||
    !meta.salt ||
    !meta.wrappedDekIv ||
    !meta.wrappedDekCt ||
    !meta.verifierIv ||
    !meta.verifierCt
  ) {
    return null;
  }
  const iterations = Math.min(1_000_000, Math.max(100_000, meta.iterations || PBKDF2_ITERATIONS));
  const saltBytes = base64ToBytes(meta.salt);
  const kek = await deriveKekFromPassphrase(passphrase, saltBytes, iterations);

  let rawDekBytes: Uint8Array | null = null;
  try {
    const rawDekBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(base64ToBytes(meta.wrappedDekIv)),
        additionalData: textEncoder.encode('BNIS-DEK-WRAP-V1'),
      },
      kek,
      toArrayBuffer(base64ToBytes(meta.wrappedDekCt))
    );
    rawDekBytes = new Uint8Array(rawDekBuf);

    const dekKey = await crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawDekBytes),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    const verifierBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(base64ToBytes(meta.verifierIv)),
        additionalData: textEncoder.encode('BNIS-VERIFIER-V1'),
      },
      dekKey,
      toArrayBuffer(base64ToBytes(meta.verifierCt))
    );
    const verifierStr = textDecoder.decode(verifierBuf);
    if (verifierStr !== VERIFIER_PLAINTEXT) {
      return null;
    }
    return dekKey;
  } catch {
    return null;
  } finally {
    if (rawDekBytes) rawDekBytes.fill(0);
  }
}

/**
 * Encrypts a single database record into an authenticated AES-256-GCM envelope
 * with a fresh random 96-bit IV and Associated Authenticated Data (AAD) bound to store + id.
 */
export async function encryptRecordWithKey<T extends { id: string }>(
  record: T,
  key: CryptoKey,
  mode: VaultEncryptionMode,
  storeName: string
): Promise<EncryptedRecordEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = textEncoder.encode(`bnis:${storeName}:${record.id}`);
  const plaintext = textEncoder.encode(JSON.stringify(record));

  const ciphertextBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: aad,
    },
    key,
    plaintext
  );

  return {
    id: record.id,
    __bnisEnc: ENVELOPE_VERSION,
    alg: 'AES-256-GCM',
    mode,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertextBuf)),
  };
}

/**
 * Decrypts and authenticates an AES-256-GCM database record envelope.
 */
export async function decryptRecordWithKey<T>(
  envelope: EncryptedRecordEnvelope,
  key: CryptoKey,
  storeName: string
): Promise<T> {
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const aad = textEncoder.encode(`bnis:${storeName}:${envelope.id}`);

  const plainBuf = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: aad,
    },
    key,
    toArrayBuffer(ct)
  );
  return JSON.parse(textDecoder.decode(plainBuf)) as T;
}

/**
 * Encrypts a full portable BackupPayload with a user-supplied backup passphrase
 * (PBKDF2-SHA256 310k + AES-256-GCM) so USB backups cannot be read without the passphrase.
 */
export async function encryptBackupPayload(
  payload: BackupPayload,
  passphrase: string
): Promise<EncryptedBackupFile> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKekFromPassphrase(passphrase, salt, PBKDF2_ITERATIONS);

  const plaintext = textEncoder.encode(JSON.stringify(payload));
  const ctBuf = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: textEncoder.encode(VAULT_BACKUP_FORMAT),
    },
    key,
    plaintext
  );

  return {
    app: 'BNIS Intake DSWD XII',
    format: VAULT_BACKUP_FORMAT,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuf)),
    exportedAt: payload.exportedAt,
  };
}

/**
 * Detects whether an uploaded backup file is a BNIS-VAULT-V1 encrypted backup envelope.
 */
export function detectEncryptedBackupFile(
  rawText: string
): { isEncrypted: true; envelope: EncryptedBackupFile } | { isEncrypted: false } {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.format === VAULT_BACKUP_FORMAT &&
      parsed.alg === 'AES-256-GCM' &&
      parsed.kdf === 'PBKDF2-SHA256' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ct === 'string'
    ) {
      return { isEncrypted: true, envelope: parsed as unknown as EncryptedBackupFile };
    }
  } catch {
    // Not valid JSON; let normal backup parser return its validation error
  }
  return { isEncrypted: false };
}

/**
 * Decrypts a BNIS-VAULT-V1 encrypted backup file using the user's passphrase.
 * Returns the raw JSON string to be passed through parseAndSanitizeBackupFile for full schema validation.
 */
export async function decryptBackupPayload(
  envelope: EncryptedBackupFile,
  passphrase: string
): Promise<{ rawJson: string } | { error: string }> {
  if (!passphrase) {
    return { error: 'Enter the backup passphrase to decrypt this vault file.' };
  }
  try {
    const iterations = Math.min(1_000_000, Math.max(100_000, Number(envelope.iterations) || PBKDF2_ITERATIONS));
    const salt = base64ToBytes(envelope.salt);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const key = await deriveKekFromPassphrase(passphrase, salt, iterations);

    const plainBuf = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: textEncoder.encode(VAULT_BACKUP_FORMAT),
      },
      key,
      toArrayBuffer(ct)
    );
    return { rawJson: textDecoder.decode(plainBuf) };
  } catch {
    return {
      error: 'Incorrect passphrase or corrupted backup file. Please verify the passphrase and try again.',
    };
  }
}
