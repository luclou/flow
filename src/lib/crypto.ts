/**
 * Client-side encryption for "cifrado" workspaces.
 *
 * AES-256-GCM with a key derived from a passphrase via PBKDF2. The
 * passphrase and the derived key never leave the browser and are never
 * written to storage — the server only ever sees a random salt and a
 * verification blob it cannot invert, plus ciphertext. A page reload forgets
 * the key; that is the point of a zero-knowledge passphrase, not a bug.
 *
 * If the passphrase is lost there is no recovery: that is inherent to the
 * model, not a missing feature.
 */

const PBKDF2_ITERATIONS = 250_000;
const VERIFY_PLAINTEXT = "flow-encrypted-workspace-v1";
const PREFIX = "enc1";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const toB64 = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)));

const fromB64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export const generateSalt = (): string => toB64(crypto.getRandomValues(new Uint8Array(16)));

const deriveKey = async (passphrase: string, saltB64: string): Promise<CryptoKey> => {
  const keyMaterial = await crypto.subtle.importKey("raw", textEncoder.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromB64(saltB64), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

const encryptRaw = async (key: CryptoKey, plaintext: string): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, textEncoder.encode(plaintext));
  return `${PREFIX}:${toB64(iv)}:${toB64(ciphertext)}`;
};

const decryptRaw = async (key: CryptoKey, payload: string): Promise<string> => {
  const [, ivB64, ctB64] = payload.split(":");
  const buf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(ivB64) },
    key,
    fromB64(ctB64),
  );
  return textDecoder.decode(buf);
};

export const isEncryptedPayload = (s: string | null | undefined): s is string =>
  !!s && s.startsWith(`${PREFIX}:`);

/** Run once, at workspace creation. */
export const setupEncryption = async (
  passphrase: string,
): Promise<{ salt: string; check: string; key: CryptoKey }> => {
  const salt = generateSalt();
  const key = await deriveKey(passphrase, salt);
  const check = await encryptRaw(key, VERIFY_PLAINTEXT);
  return { salt, check, key };
};

/**
 * Derives the key from an entered passphrase and confirms it against the
 * stored check. Returns null on a wrong passphrase — including a corrupt
 * check, which AES-GCM's auth tag turns into a decrypt failure rather than
 * garbled output, so a wrong guess never silently "succeeds".
 */
export const unlockEncryption = async (passphrase: string, salt: string, check: string): Promise<CryptoKey | null> => {
  const key = await deriveKey(passphrase, salt);
  try {
    const plain = await decryptRaw(key, check);
    return plain === VERIFY_PLAINTEXT ? key : null;
  } catch {
    return null;
  }
};

export const encryptField = (key: CryptoKey, plaintext: string): Promise<string> => encryptRaw(key, plaintext);

/**
 * Como `decryptField`, mas falha em vez de devolver um aviso. É a que serve
 * quando o resultado vai ser gravado — re-cifrar para outro espaço com a
 * versão tolerante escrevia "⚠️ Não foi possível decifrar" por cima do título.
 */
export const decryptFieldStrict = async (key: CryptoKey, payload: string): Promise<string> =>
  isEncryptedPayload(payload) ? decryptRaw(key, payload) : payload;

/** Tolerates plain (non-"enc1:") text so optimistic local writes round-trip untouched. */
export const decryptField = async (key: CryptoKey, payload: string): Promise<string> => {
  if (!isEncryptedPayload(payload)) return payload;
  try {
    return await decryptRaw(key, payload);
  } catch {
    return "⚠️ Não foi possível decifrar";
  }
};
