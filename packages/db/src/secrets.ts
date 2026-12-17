import { KMSClient, GenerateDataKeyCommand, DecryptCommand } from '@aws-sdk/client-kms';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
function kms(keyId?: string) {
  if (!keyId) throw Error('KMS configuration required');
  return new KMSClient({});
}
export async function seal(keyId: string | undefined, purpose: string, value: string) {
  const key = await kms(keyId).send(
    new GenerateDataKeyCommand({ KeyId: keyId, KeySpec: 'AES_256', EncryptionContext: { purpose } }),
  );
  try {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key.Plaintext!, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [key.CiphertextBlob!, iv, cipher.getAuthTag(), data]
      .map((b) => Buffer.from(b).toString('base64'))
      .join('.');
  } finally {
    key.Plaintext?.fill(0);
  }
}
export async function unseal(keyId: string | undefined, purpose: string, value: string) {
  const [blob, iv, tag, data] = value.split('.').map((s) => Buffer.from(s, 'base64'));
  const key = await kms(keyId).send(
    new DecryptCommand({ KeyId: keyId, CiphertextBlob: blob, EncryptionContext: { purpose } }),
  );
  try {
    const cipher = createDecipheriv('aes-256-gcm', key.Plaintext!, iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(data), cipher.final()]).toString('utf8');
  } finally {
    key.Plaintext?.fill(0);
  }
}
