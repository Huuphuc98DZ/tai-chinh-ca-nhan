import { decryptPayload, encryptPayload } from './cryptoVault.js';

const TEXT_ENCODER = new TextEncoder();
const NTFY_BASE = 'https://ntfy.sh';
const ANCHOR_API_BASE = 'https://api.restful-api.dev/objects';
const ANCHOR_REGISTRY_ID = 'ff808181a2289a8e01a255313fd65b2f';
const LOCAL_SLOT_CACHE_PREFIX = 'tdt_anchor_obj_v3_';
const DEVICE_ID_KEY = 'tdt_device_id_v1';

export const MIN_CLOUD_PASSPHRASE_LENGTH = 8;
export const CLOUD_ENVELOPE_ITERATIONS = 310000;
export const CLOUD_ADDRESS_ITERATIONS = 100000;

export function normalizeVaultId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getOrCreateDeviceId(ephemeral = false) {
  const randomId = () =>
    `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  if (ephemeral || typeof localStorage === 'undefined') {
    return randomId();
  }
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const created = randomId();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return randomId();
  }
}

function getCachedAnchorId(anchorSlot) {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(LOCAL_SLOT_CACHE_PREFIX + anchorSlot);
  } catch {
    return null;
  }
}

function setCachedAnchorId(anchorSlot, objId) {
  if (!objId || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_SLOT_CACHE_PREFIX + anchorSlot, objId);
  } catch {
    // ignore storage quota errors
  }
}

export async function deriveCloudAddresses(
  vaultId,
  passphrase,
  iterations = CLOUD_ADDRESS_ITERATIONS
) {
  const cleanId = normalizeVaultId(vaultId);
  if (!cleanId || cleanId.length < 3) {
    throw new Error('INVALID_VAULT_ID');
  }
  const cleanPass = String(passphrase || '');
  if (cleanPass.trim().length < MIN_CLOUD_PASSPHRASE_LENGTH) {
    throw new Error('CLOUD_PASSPHRASE_TOO_SHORT');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WEB_CRYPTO_UNAVAILABLE');
  }
  const baseKey = await subtle.importKey(
    'raw',
    TEXT_ENCODER.encode(cleanPass),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: TEXT_ENCODER.encode(`tdt_cloud_v3:${cleanId}`),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );
  const hex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return {
    cleanVaultId: cleanId,
    ntfyTopic: `tdt_v3_${hex.slice(0, 36)}`,
    anchorSlot: `s_${hex.slice(36, 64)}`,
  };
}

async function resolveOrCreateAnchorObjectId(
  anchorSlot,
  { createIfMissing = false, knownAnchorId = '' } = {}
) {
  if (knownAnchorId) {
    setCachedAnchorId(anchorSlot, knownAnchorId);
    return knownAnchorId;
  }
  const cached = getCachedAnchorId(anchorSlot);
  if (cached) return cached;

  try {
    const regRes = await fetch(`${ANCHOR_API_BASE}/${ANCHOR_REGISTRY_ID}`);
    let slots = {};
    if (regRes.ok) {
      const regJson = await regRes.json();
      slots = regJson?.data?.slots || {};
      if (slots[anchorSlot]) {
        setCachedAnchorId(anchorSlot, slots[anchorSlot]);
        return slots[anchorSlot];
      }
    }

    if (!createIfMissing) return null;

    // Create dedicated encrypted vault object
    const createRes = await fetch(ANCHOR_API_BASE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `tdt_vault_${anchorSlot.slice(0, 10)}`,
        data: { v: 3, rev: 0, envelope: null },
      }),
    });
    if (!createRes.ok) return null;
    const created = await createRes.json();
    const newObjId = created?.id;
    if (!newObjId) return null;

    // Register slot -> objectId mapping best-effort
    const nextSlots = { ...slots, [anchorSlot]: newObjId };
    await fetch(`${ANCHOR_API_BASE}/${ANCHOR_REGISTRY_ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'tdt_e2ee_cloud_registry_v3',
        data: { v: 3, slots: nextSlots },
      }),
    }).catch(() => {});

    setCachedAnchorId(anchorSlot, newObjId);
    return newObjId;
  } catch {
    return null;
  }
}

async function extractPacketFromNtfyEvent(ev) {
  if (!ev || ev.event !== 'message') return null;
  try {
    if (ev.attachment?.url) {
      const attRes = await fetch(ev.attachment.url);
      if (!attRes.ok) return null;
      return await attRes.json();
    }
    if (ev.message && ev.message.startsWith('{')) {
      return JSON.parse(ev.message);
    }
  } catch {
    return null;
  }
  return null;
}

async function pullFromNtfyRelay(ntfyTopic, passphrase, anchorSlot) {
  try {
    const res = await fetch(`${NTFY_BASE}/${ntfyTopic}/json?poll=1`);
    if (!res.ok) return null;
    const text = await res.text();
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .reverse();

    for (const line of lines) {
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        continue;
      }
      const pkt = await extractPacketFromNtfyEvent(ev);
      if (pkt?.anchorId) {
        setCachedAnchorId(anchorSlot, pkt.anchorId);
      }
      if (pkt?.kind === 'VAULT_SNAPSHOT' && pkt?.envelope?.v === 1) {
        try {
          const state = await decryptPayload(pkt.envelope, passphrase);
          const resolvedAnchor = pkt.anchorId || state?.settings?.cloudAnchorId || '';
          if (resolvedAnchor) setCachedAnchorId(anchorSlot, resolvedAnchor);
          return {
            state,
            revision: Number(pkt.rev || state?.revision || 1),
            updatedAt: pkt.updatedAt || state?.updatedAt || '',
            anchorId: resolvedAnchor,
            source: 'ntfy',
          };
        } catch {
          // Ignore undecipherable packet
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function pullFromAnchorStore(anchorSlot, passphrase, knownAnchorId = '') {
  try {
    const objId = await resolveOrCreateAnchorObjectId(anchorSlot, {
      createIfMissing: false,
      knownAnchorId,
    });
    if (!objId) return null;
    const res = await fetch(`${ANCHOR_API_BASE}/${objId}`);
    if (!res.ok) return null;
    const json = await res.json();
    const data = json?.data;
    if (!data?.envelope || data.envelope.v !== 1) return null;
    const state = await decryptPayload(data.envelope, passphrase);
    return {
      state,
      revision: Number(data.rev || state?.revision || 1),
      updatedAt: data.updatedAt || state?.updatedAt || '',
      anchorId: objId,
      source: 'anchor',
    };
  } catch {
    return null;
  }
}

export async function autoPullCloudVault(vaultId, passphrase, { knownAnchorId = '' } = {}) {
  const { cleanVaultId, ntfyTopic, anchorSlot } = await deriveCloudAddresses(vaultId, passphrase);
  const [ntfySnap, anchorSnap] = await Promise.all([
    pullFromNtfyRelay(ntfyTopic, passphrase, anchorSlot),
    pullFromAnchorStore(anchorSlot, passphrase, knownAnchorId),
  ]);

  // If ntfy delivered an anchorId that anchorSnap hadn't known yet, try pulling anchor once
  let finalAnchorSnap = anchorSnap;
  if (!anchorSnap && ntfySnap?.anchorId && ntfySnap.anchorId !== knownAnchorId) {
    finalAnchorSnap = await pullFromAnchorStore(anchorSlot, passphrase, ntfySnap.anchorId);
  }

  const candidates = [ntfySnap, finalAnchorSnap].filter(Boolean);
  if (candidates.length === 0) {
    return { found: false, state: null, revision: 0, anchorId: knownAnchorId || '', cleanVaultId };
  }

  candidates.sort((a, b) => {
    if (b.revision !== a.revision) return b.revision - a.revision;
    return String(b.updatedAt).localeCompare(String(a.updatedAt));
  });

  const best = candidates[0];
  return {
    found: true,
    state: best.state,
    revision: best.revision,
    anchorId: best.anchorId || knownAnchorId || '',
    source: best.source,
    cleanVaultId,
  };
}

export async function autoPushCloudVault(
  state,
  vaultId,
  passphrase,
  deviceId = 'dev',
  { iterations = CLOUD_ENVELOPE_ITERATIONS } = {}
) {
  if (!vaultId || !passphrase || !state) {
    return { ok: false, anchorId: '', ntfyOk: false, anchorOk: false };
  }
  const { ntfyTopic, anchorSlot } = await deriveCloudAddresses(vaultId, passphrase);
  const knownAnchorId = state?.settings?.cloudAnchorId || '';

  const objId = await resolveOrCreateAnchorObjectId(anchorSlot, {
    createIfMissing: true,
    knownAnchorId,
  }).catch(() => knownAnchorId || null);

  const stateToEncrypt =
    objId && state?.settings?.cloudAnchorId !== objId
      ? {
          ...state,
          settings: {
            ...state.settings,
            cloudAnchorId: objId,
          },
        }
      : state;

  const envelope = await encryptPayload(stateToEncrypt, passphrase, iterations);
  const packet = {
    kind: 'VAULT_SNAPSHOT',
    rev: Number(stateToEncrypt.revision) || 1,
    updatedAt: stateToEncrypt.updatedAt || new Date().toISOString(),
    sender: deviceId,
    anchorId: objId || '',
    envelope,
  };
  const serialized = JSON.stringify(packet);

  const pushNtfyPromise = (async () => {
    if (serialized.length < 3500) {
      const r = await fetch(`${NTFY_BASE}/${ntfyTopic}`, {
        method: 'POST',
        body: serialized,
      });
      return r.ok;
    }
    const r = await fetch(`${NTFY_BASE}/${ntfyTopic}`, {
      method: 'PUT',
      headers: { Filename: 'vault.enc.json' },
      body: serialized,
    });
    return r.ok;
  })().catch(() => false);

  const pushAnchorPromise = (async () => {
    if (!objId) return false;
    const r = await fetch(`${ANCHOR_API_BASE}/${objId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `tdt_vault_${anchorSlot.slice(0, 10)}`,
        data: {
          v: 3,
          rev: packet.rev,
          updatedAt: packet.updatedAt,
          envelope,
        },
      }),
    });
    return r.ok;
  })().catch(() => false);

  const [ntfyOk, anchorOk] = await Promise.all([pushNtfyPromise, pushAnchorPromise]);
  return {
    ok: Boolean(ntfyOk || anchorOk),
    anchorId: objId || '',
    ntfyOk,
    anchorOk,
  };
}

export function subscribeLiveCloudSync({
  vaultId,
  passphrase,
  deviceId,
  getCurrentState,
  onRemoteState,
}) {
  if (typeof EventSource === 'undefined' || !vaultId || !passphrase) {
    return () => {};
  }

  let es = null;
  let closed = false;

  deriveCloudAddresses(vaultId, passphrase)
    .then(({ ntfyTopic, anchorSlot }) => {
      if (closed) return;
      es = new EventSource(`${NTFY_BASE}/${ntfyTopic}/sse`);

      // Broadcast wake-up ping so any online peer with higher revision responds immediately
      const current = getCurrentState?.();
      fetch(`${NTFY_BASE}/${ntfyTopic}`, {
        method: 'POST',
        body: JSON.stringify({
          kind: 'NEED_LATEST',
          rev: Number(current?.revision) || 0,
          sender: deviceId,
          anchorId: current?.settings?.cloudAnchorId || '',
        }),
      }).catch(() => {});

      es.onmessage = async (msgEvent) => {
        if (closed) return;
        let ev;
        try {
          ev = JSON.parse(msgEvent.data);
        } catch {
          return;
        }
        const pkt = await extractPacketFromNtfyEvent(ev);
        if (!pkt || pkt.sender === deviceId) return;
        if (pkt.anchorId) {
          setCachedAnchorId(anchorSlot, pkt.anchorId);
        }

        const localState = getCurrentState?.();
        const localRev = Number(localState?.revision) || 0;

        if (pkt.kind === 'NEED_LATEST' && localState && localRev > (Number(pkt.rev) || 0)) {
          autoPushCloudVault(localState, vaultId, passphrase, deviceId).catch(() => {});
          return;
        }

        if (pkt.kind === 'VAULT_SNAPSHOT' && pkt.envelope?.v === 1) {
          const incomingRev = Number(pkt.rev) || 0;
          if (incomingRev > localRev) {
            try {
              const decrypted = await decryptPayload(pkt.envelope, passphrase);
              onRemoteState?.(decrypted, pkt.anchorId || decrypted?.settings?.cloudAnchorId || '');
            } catch {
              // Ignore undecipherable packet
            }
          }
        }
      };
    })
    .catch(() => {});

  return () => {
    closed = true;
    if (es) {
      es.close();
    }
  };
}
