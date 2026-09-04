import React, { createContext, useCallback, useContext, useState } from "react";
import { List } from "@/src/types";
import { unlockEncryption } from "./crypto";

interface EncryptionContextValue {
  isUnlocked: (listId: string) => boolean;
  getKey: (listId: string) => CryptoKey | undefined;
  unlock: (list: List, passphrase: string) => Promise<boolean>;
  /** Lets the creation flow skip a redundant PBKDF2 re-derivation. */
  registerKey: (listId: string, key: CryptoKey) => void;
  lock: (listId: string) => void;
}

const EncryptionContext = createContext<EncryptionContextValue | null>(null);

/**
 * Holds unlocked keys for "cifrado" workspaces, in memory only, for the
 * current session. Nothing here is ever persisted — a reload re-locks
 * everything, which is the whole point of a passphrase the server never sees.
 */
export const EncryptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [keys, setKeys] = useState<Record<string, CryptoKey>>({});

  const registerKey = useCallback((listId: string, key: CryptoKey) => {
    setKeys((prev) => ({ ...prev, [listId]: key }));
  }, []);

  const unlock = useCallback(async (list: List, passphrase: string) => {
    if (!list.encSalt || !list.encCheck) return false;
    const key = await unlockEncryption(passphrase, list.encSalt, list.encCheck);
    if (!key) return false;
    setKeys((prev) => ({ ...prev, [list.id]: key }));
    return true;
  }, []);

  const lock = useCallback((listId: string) => {
    setKeys((prev) => {
      const next = { ...prev };
      delete next[listId];
      return next;
    });
  }, []);

  const isUnlocked = useCallback((listId: string) => !!keys[listId], [keys]);
  const getKey = useCallback((listId: string) => keys[listId], [keys]);

  return (
    <EncryptionContext.Provider value={{ isUnlocked, getKey, unlock, registerKey, lock }}>
      {children}
    </EncryptionContext.Provider>
  );
};

export const useEncryption = (): EncryptionContextValue => {
  const ctx = useContext(EncryptionContext);
  if (!ctx) throw new Error("useEncryption must be used within EncryptionProvider");
  return ctx;
};
