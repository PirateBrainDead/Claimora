import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface EncryptedEnvelope {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string; // base64
  tag: string; // base64
  ct: string; // base64
}

export class SecretVault {
  private readonly masterKey: Buffer;
  public readonly keySource: 'env' | 'file' | 'generated';

  constructor(masterKeyPath: string, envSecret: string | null) {
    if (envSecret && envSecret.length > 0) {
      // Accept raw 64-char hex key directly, otherwise derive 32-byte key via scrypt with fixed app domain salt
      if (/^[a-fA-F0-9]{64}$/.test(envSecret)) {
        this.masterKey = Buffer.from(envSecret, 'hex');
      } else {
        this.masterKey = crypto.scryptSync(envSecret, 'claimora-vault-v1', 32);
      }
      this.keySource = 'env';
      return;
    }

    fs.mkdirSync(path.dirname(masterKeyPath), { recursive: true });
    if (fs.existsSync(masterKeyPath)) {
      const raw = fs.readFileSync(masterKeyPath, 'utf8').trim();
      if (!/^[a-fA-F0-9]{64}$/.test(raw)) {
        throw new Error(`Invalid master key format at ${masterKeyPath}. Expected 64 hex characters.`);
      }
      this.masterKey = Buffer.from(raw, 'hex');
      this.keySource = 'file';
      return;
    }

    this.masterKey = crypto.randomBytes(32);
    fs.writeFileSync(masterKeyPath, this.masterKey.toString('hex') + '\n', {
      encoding: 'utf8',
      mode: 0o600,
    });
    try {
      fs.chmodSync(masterKeyPath, 0o600);
    } catch {
      // chmod may be a no-op on Windows filesystems
    }
    this.keySource = 'generated';
  }

  /**
   * Derives a scoped 256-bit key per context (e.g., accountId) using HKDF-SHA256
   * so ciphertexts cannot be swapped across accounts.
   */
  private deriveContextKey(context: string): Buffer {
    const derived = crypto.hkdfSync(
      'sha256',
      this.masterKey,
      Buffer.from('claimora-secret-salt-v1', 'utf8'),
      Buffer.from(context, 'utf8'),
      32
    );
    return Buffer.from(derived);
  }

  encryptJson<T>(data: T, context: string): string {
    const key = this.deriveContextKey(context);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const envelope: EncryptedEnvelope = {
      v: 1,
      alg: 'aes-256-gcm',
      iv: iv.toString('base64'),
      tag: authTag.toString('base64'),
      ct: ciphertext.toString('base64'),
    };
    return JSON.stringify(envelope);
  }

  decryptJson<T>(payload: string, context: string): T {
    const envelope = JSON.parse(payload) as EncryptedEnvelope;
    if (envelope.v !== 1 || envelope.alg !== 'aes-256-gcm') {
      throw new Error('Unsupported encrypted envelope version or algorithm');
    }
    const key = this.deriveContextKey(context);
    const iv = Buffer.from(envelope.iv, 'base64');
    const authTag = Buffer.from(envelope.tag, 'base64');
    const ciphertext = Buffer.from(envelope.ct, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  }

  getKeyFingerprint(): string {
    return crypto.createHash('sha256').update(this.masterKey).digest('hex').slice(0, 12);
  }
}
