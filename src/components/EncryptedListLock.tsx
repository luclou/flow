import React, { useState } from "react";
import { Lock } from "lucide-react";
import { List } from "@/src/types";
import { useEncryption } from "@/src/lib/encryption-provider";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

/**
 * Replaces the whole task view for an encrypted, locked workspace. The
 * passphrase is never sent anywhere — `unlock` derives a key locally and
 * checks it against the stored (harmless) verification blob.
 */
export const EncryptedListLock = ({ list }: { list: List }) => {
  const { unlock } = useEncryption();
  const [passphrase, setPassphrase] = useState("");
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) return;
    setChecking(true);
    const ok = await unlock(list, passphrase);
    setChecking(false);
    if (!ok) {
      setError(true);
      return;
    }
    setPassphrase("");
  };

  return (
    <div className="mx-auto mt-16 max-w-sm text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
        <Lock size={20} className="text-slate-500 dark:text-slate-400" />
      </div>
      <h2 className="mb-1 text-base font-medium text-slate-900 dark:text-slate-50">Espaço cifrado</h2>
      <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">
        Introduz a frase-passe de "{list.name}" para veres as tarefas.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input
          autoFocus
          type="password"
          value={passphrase}
          onChange={(e) => {
            setPassphrase(e.target.value);
            setError(false);
          }}
          placeholder="Frase-passe"
          className={error ? "border-red-400 focus-visible:ring-red-400" : ""}
        />
        {error && <p className="text-xs text-red-600 dark:text-red-400">Frase-passe incorreta.</p>}
        <Button type="submit" disabled={!passphrase || checking}>
          {checking ? "A verificar…" : "Desbloquear"}
        </Button>
      </form>
    </div>
  );
};
