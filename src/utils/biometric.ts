const BIOMETRIC_CONFIG_KEY = 'nbudget_biometric_lock_v1';

export interface BiometricLockConfig {
  credentialId: string;
  rpId: string;
  userId: string;
  publicKeySpki?: string;
  publicKeyAlgorithm?: number;
  createdAt: number;
}

export interface BiometricSupportStatus {
  supported: boolean;
  reason?: string;
}

export interface BiometricVerifyResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function bufferToBase64Url(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqualsBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function constantTimeEqualsStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * Converts an ASN.1 DER-encoded ECDSA signature into fixed 64-byte IEEE P1363 (r || s) format
 * required by Web Crypto `crypto.subtle.verify` for ES256 (P-256).
 */
function derEcdsaToP1363(der: Uint8Array): Uint8Array | null {
  if (der.length === 64 && der[0] !== 0x30) {
    return der;
  }
  if (der.length < 8 || der[0] !== 0x30) return null;

  let offset = 1;
  let seqLen = der[offset++];
  if (seqLen & 0x80) {
    const lenBytes = seqLen & 0x7f;
    if (lenBytes === 0 || lenBytes > 2 || offset + lenBytes > der.length) return null;
    seqLen = 0;
    for (let i = 0; i < lenBytes; i++) {
      seqLen = (seqLen << 8) | der[offset++];
    }
  }
  if (offset + seqLen > der.length) return null;

  const readInt32 = (): Uint8Array | null => {
    if (offset + 2 > der.length || der[offset++] !== 0x02) return null;
    const len = der[offset++];
    if (len <= 0 || offset + len > der.length) return null;
    let slice = der.subarray(offset, offset + len);
    offset += len;
    while (slice.length > 0 && slice[0] === 0x00) {
      slice = slice.subarray(1);
    }
    if (slice.length > 32) return null;
    const out = new Uint8Array(32);
    out.set(slice, 32 - slice.length);
    return out;
  };

  const r = readInt32();
  const s = readInt32();
  if (!r || !s) return null;

  const combined = new Uint8Array(64);
  combined.set(r, 0);
  combined.set(s, 32);
  return combined;
}

function mapWebAuthnError(err: unknown, fallback: string): { cancelled: boolean; message: string } {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
      return {
        cancelled: true,
        message: 'Vérification biométrique annulée ou non autorisée dans ce contexte.',
      };
    }
    if (err.name === 'SecurityError') {
      return {
        cancelled: false,
        message: 'La biométrie n’est pas autorisée sur ce domaine.',
      };
    }
    if (err.name === 'NotSupportedError') {
      return {
        cancelled: false,
        message: 'Capteur biométrique non pris en charge par ce navigateur.',
      };
    }
    if (err.name === 'InvalidStateError') {
      return {
        cancelled: false,
        message: 'Un accès biométrique est déjà enregistré sur cet appareil.',
      };
    }
  }
  return {
    cancelled: false,
    message: err instanceof Error && err.message ? err.message : fallback,
  };
}

export async function checkBiometricSupport(): Promise<BiometricSupportStatus> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, reason: 'Environnement navigateur indisponible.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason: 'La biométrie requiert une connexion sécurisée (HTTPS).',
    };
  }
  if (
    typeof window.PublicKeyCredential === 'undefined' ||
    !navigator.credentials ||
    typeof navigator.credentials.create !== 'function' ||
    typeof navigator.credentials.get !== 'function'
  ) {
    return {
      supported: false,
      reason: 'Ce navigateur ne prend pas en charge la biométrie locale.',
    };
  }
  try {
    const available =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        reason: 'Aucun capteur biométrique (Face ID, Touch ID, empreinte) détecté.',
      };
    }
    return { supported: true };
  } catch {
    return {
      supported: false,
      reason: 'Impossible de vérifier le capteur biométrique de l’appareil.',
    };
  }
}

export function loadBiometricLockConfig(): BiometricLockConfig | null {
  try {
    const raw = window.localStorage.getItem(BIOMETRIC_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BiometricLockConfig>;
    if (
      typeof parsed.credentialId === 'string' &&
      parsed.credentialId.length >= 16 &&
      typeof parsed.rpId === 'string' &&
      parsed.rpId.length >= 1 &&
      typeof parsed.userId === 'string' &&
      parsed.userId.length >= 8
    ) {
      return {
        credentialId: parsed.credentialId,
        rpId: parsed.rpId,
        userId: parsed.userId,
        publicKeySpki:
          typeof parsed.publicKeySpki === 'string' ? parsed.publicKeySpki : undefined,
        publicKeyAlgorithm:
          typeof parsed.publicKeyAlgorithm === 'number' ? parsed.publicKeyAlgorithm : undefined,
        createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function removeBiometricLock(): void {
  try {
    window.localStorage.removeItem(BIOMETRIC_CONFIG_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export async function enrollBiometric(): Promise<BiometricLockConfig> {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    throw new Error(support.reason || 'Biométrie indisponible sur cet appareil.');
  }

  const challengeBytes = randomBytes(32);
  const userIdBytes = randomBytes(16);
  const rpId = window.location.hostname;

  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: toExactArrayBuffer(challengeBytes),
        rp: {
          name: 'N Budget',
          id: rpId,
        },
        user: {
          id: toExactArrayBuffer(userIdBytes),
          name: 'nbudget-local',
          displayName: 'N Budget (Local)',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    });

    if (!(credential instanceof PublicKeyCredential)) {
      throw new Error('Création de la clé biométrique refusée.');
    }

    const response = credential.response as AuthenticatorAttestationResponse;
    const clientDataRaw = new TextDecoder().decode(response.clientDataJSON);
    const clientData = JSON.parse(clientDataRaw) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };

    if (
      clientData.type !== 'webauthn.create' ||
      !clientData.challenge ||
      !constantTimeEqualsStr(clientData.challenge, bufferToBase64Url(challengeBytes)) ||
      clientData.origin !== window.location.origin
    ) {
      throw new Error('Réponse biométrique invalide.');
    }

    let publicKeySpki: string | undefined;
    let publicKeyAlgorithm: number | undefined;
    if (typeof response.getPublicKey === 'function') {
      const spki = response.getPublicKey();
      if (spki) {
        publicKeySpki = bufferToBase64Url(spki);
        if (typeof response.getPublicKeyAlgorithm === 'function') {
          publicKeyAlgorithm = response.getPublicKeyAlgorithm();
        }
      }
    }

    const config: BiometricLockConfig = {
      credentialId: bufferToBase64Url(credential.rawId),
      rpId,
      userId: bufferToBase64Url(userIdBytes),
      publicKeySpki,
      publicKeyAlgorithm,
      createdAt: Date.now(),
    };

    window.localStorage.setItem(BIOMETRIC_CONFIG_KEY, JSON.stringify(config));
    return config;
  } catch (err) {
    const mapped = mapWebAuthnError(err, 'Impossible d’activer la biométrie.');
    throw new Error(mapped.message);
  }
}

export async function verifyBiometric(
  config: BiometricLockConfig
): Promise<BiometricVerifyResult> {
  const support = await checkBiometricSupport();
  if (!support.supported) {
    return {
      ok: false,
      message: support.reason || 'Biométrie indisponible sur cet appareil.',
    };
  }

  if (config.rpId !== window.location.hostname) {
    return {
      ok: false,
      message:
        'Clé biométrique liée à un autre domaine. Déverrouillez avec le PIN puis réactivez la biométrie.',
    };
  }

  const challengeBytes = randomBytes(32);

  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: toExactArrayBuffer(challengeBytes),
        rpId: config.rpId,
        allowCredentials: [
          {
            type: 'public-key',
            id: toExactArrayBuffer(base64UrlToUint8Array(config.credentialId)),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    });

    if (!(assertion instanceof PublicKeyCredential)) {
      return { ok: false, message: 'Authentification biométrique invalide.' };
    }

    if (bufferToBase64Url(assertion.rawId) !== config.credentialId) {
      return { ok: false, message: 'Identifiant biométrique non reconnu.' };
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    const clientDataRaw = new TextDecoder().decode(response.clientDataJSON);
    const clientData = JSON.parse(clientDataRaw) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };

    if (
      clientData.type !== 'webauthn.get' ||
      !clientData.challenge ||
      !constantTimeEqualsStr(clientData.challenge, bufferToBase64Url(challengeBytes)) ||
      clientData.origin !== window.location.origin
    ) {
      return { ok: false, message: 'Jeton biométrique invalide.' };
    }

    const authData = new Uint8Array(response.authenticatorData);
    if (authData.length < 37 || typeof crypto === 'undefined' || !crypto.subtle) {
      return { ok: false, message: 'Données biométriques incomplètes.' };
    }

    const expectedRpIdHash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(config.rpId))
    );
    if (!constantTimeEqualsBytes(authData.subarray(0, 32), expectedRpIdHash)) {
      return { ok: false, message: 'Domaine biométrique non vérifié.' };
    }

    // Flags byte (index 32): bit 0 (0x01) = User Present, bit 2 (0x04) = User Verified
    const flags = authData[32];
    if ((flags & 0x05) !== 0x05) {
      return { ok: false, message: 'La vérification biométrique n’a pas été confirmée.' };
    }

    // Verify cryptographic signature when the public key was captured during enrollment
    if (config.publicKeySpki && (config.publicKeyAlgorithm === -7 || config.publicKeyAlgorithm === -257)) {
      const clientDataHash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', response.clientDataJSON)
      );
      const signedData = new Uint8Array(authData.length + clientDataHash.length);
      signedData.set(authData, 0);
      signedData.set(clientDataHash, authData.length);

      const spkiBytes = base64UrlToUint8Array(config.publicKeySpki);
      const rawSig = new Uint8Array(response.signature);

      if (config.publicKeyAlgorithm === -7) {
        const p1363Sig = derEcdsaToP1363(rawSig);
        if (!p1363Sig) {
          return { ok: false, message: 'Signature biométrique invalide.' };
        }
        const key = await crypto.subtle.importKey(
          'spki',
          toExactArrayBuffer(spkiBytes),
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const valid = await crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          key,
          toExactArrayBuffer(p1363Sig),
          toExactArrayBuffer(signedData)
        );
        if (!valid) {
          return { ok: false, message: 'Signature biométrique rejetée.' };
        }
      } else {
        const key = await crypto.subtle.importKey(
          'spki',
          toExactArrayBuffer(spkiBytes),
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
          false,
          ['verify']
        );
        const valid = await crypto.subtle.verify(
          'RSASSA-PKCS1-v1_5',
          key,
          toExactArrayBuffer(rawSig),
          toExactArrayBuffer(signedData)
        );
        if (!valid) {
          return { ok: false, message: 'Signature biométrique rejetée.' };
        }
      }
    }

    return { ok: true };
  } catch (err) {
    const mapped = mapWebAuthnError(err, 'Échec de la vérification biométrique.');
    return { ok: false, cancelled: mapped.cancelled, message: mapped.message };
  }
}
