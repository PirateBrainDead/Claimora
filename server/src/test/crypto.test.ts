import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SecretVault } from '../crypto.js';

test('SecretVault encrypts, decrypts, persists key, and detects account-context tampering', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'claimora-vault-'));
  const keyPath = path.join(tmpDir, 'master.key');
  try {
    const vault1 = new SecretVault(keyPath, null);
    assert.equal(vault1.keySource, 'generated');
    assert.ok(fs.existsSync(keyPath));

    const secret = { refreshToken: 'rt_super_secret_12345', accountName: 'demo' };
    const encrypted = vault1.encryptJson(secret, 'account:acc_1');
    assert.ok(!encrypted.includes('rt_super_secret_12345'), 'Ciphertext must never leak plaintext');

    // Reload from persisted key file
    const vault2 = new SecretVault(keyPath, null);
    assert.equal(vault2.keySource, 'file');
    assert.equal(vault2.getKeyFingerprint(), vault1.getKeyFingerprint());

    const decrypted = vault2.decryptJson<typeof secret>(encrypted, 'account:acc_1');
    assert.deepEqual(decrypted, secret);

    // Swapping AAD/context must fail authentication tag verification
    assert.throws(() => {
      vault2.decryptJson(encrypted, 'account:acc_2');
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
