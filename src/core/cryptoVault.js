const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < arr.length; i += chunkSize) {
    const slice = arr.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(arr).toString('base64');
}

export function base64ToBytes(base64) {
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

function toBase64Url(str) {
  const b64 = bytesToBase64(TEXT_ENCODER.encode(str));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64Url) {
  const padded = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bytes = base64ToBytes(padded + '='.repeat(padLen));
  return TEXT_DECODER.decode(bytes);
}

async function deriveAesGcmKey(passphrase, saltBytes, iterations = 100000) {
  if (!passphrase || typeof passphrase !== 'string' || passphrase.trim().length < 4) {
    throw new Error('PASSPHRASE_TOO_SHORT');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WEB_CRYPTO_UNAVAILABLE');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPayload(dataObject, passphrase, iterations = 100000) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(passphrase, salt, iterations);
  const plaintextBytes = TEXT_ENCODER.encode(JSON.stringify(dataObject));
  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintextBytes
  );
  return {
    v: 1,
    alg: 'AES-256-GCM',
    iter: iterations,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
    ts: new Date().toISOString(),
  };
}

export async function decryptPayload(envelope, passphrase) {
  if (
    !envelope ||
    envelope.v !== 1 ||
    typeof envelope.salt !== 'string' ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.ct !== 'string'
  ) {
    throw new Error('INVALID_VAULT_ENVELOPE');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ct);
  const iterations = Number(envelope.iter) > 0 ? Number(envelope.iter) : 100000;
  const key = await deriveAesGcmKey(passphrase, salt, iterations);
  try {
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    const jsonText = TEXT_DECODER.decode(new Uint8Array(plainBuffer));
    return JSON.parse(jsonText);
  } catch {
    throw new Error('INVALID_PASSPHRASE');
  }
}

export async function createPairingToken(syncConfig, passphrase, iterations = 100000) {
  const cleanConfig = {
    scriptUrl: String(syncConfig?.scriptUrl || '').trim(),
    syncSecret: String(syncConfig?.syncSecret || '').trim(),
    exportReadableSheets: Boolean(syncConfig?.exportReadableSheets),
  };
  if (!cleanConfig.scriptUrl || !cleanConfig.syncSecret) {
    throw new Error('MISSING_SYNC_CONFIG');
  }
  const envelope = await encryptPayload(cleanConfig, passphrase, iterations);
  return `TDT1.${toBase64Url(JSON.stringify(envelope))}`;
}

export async function parsePairingToken(tokenString, passphrase) {
  const raw = String(tokenString || '').trim();
  if (!raw.startsWith('TDT1.')) {
    throw new Error('INVALID_PAIRING_TOKEN');
  }
  let envelope;
  try {
    envelope = JSON.parse(fromBase64Url(raw.slice(5)));
  } catch {
    throw new Error('INVALID_PAIRING_TOKEN');
  }
  return decryptPayload(envelope, passphrase);
}

export async function fingerprintSecret(text) {
  const bytes = TEXT_ENCODER.encode(String(text || ''));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 4)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function generateRandomSecret(byteLength = 24) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
