import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Braces, FlaskConical, Lock, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { useOptionalSession } from "@/components/vt/session";
import { VtButton, VtSelect } from "@/components/vt/surfaces";
import { ENV_VAR_KEY_REGEX, VARIABLE_ENVIRONMENT_LABELS } from "@/lib/ai";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { EnvironmentVariable, VariableEnvironment } from "@/types/verticeApi";

export function normalizeVariableKeyInput(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_");
}

export interface VariableSecretModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: EnvironmentVariable | null;
}

export function VariableSecretModal({ open, onOpenChange, editing }: VariableSecretModalProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;

  const [keyName, setKeyName] = useState("");
  const [valueInput, setValueInput] = useState("");
  const [isSecret, setIsSecret] = useState(false);
  const [environment, setEnvironment] = useState<VariableEnvironment>("production");
  const [description, setDescription] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [valueError, setValueError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setKeyName(editing.key);
      setValueInput(editing.is_secret ? "" : editing.value_preview);
      setIsSecret(editing.is_secret);
      setEnvironment(editing.environment);
      setDescription(editing.description);
    } else {
      setKeyName("");
      setValueInput("");
      setIsSecret(false);
      setEnvironment("production");
      setDescription("");
    }
    setKeyError(null);
    setValueError(null);
    setSubmitError(null);
  }, [open, editing]);

  const upsertMutation = useMutation({
    mutationFn: () => {
      const trimmedVal = valueInput.trim();
      return getApiClient().upsertVariable({
        ...(editing ? { id: editing.id } : {}),
        key: keyName.trim(),
        ...(trimmedVal ? { value: trimmedVal } : {}),
        is_secret: isSecret,
        environment,
        description: description.trim(),
      });
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: queryKeys.variables.all(activeOrgId) });
      toast.success(
        editing
          ? `Variável ${saved.key} atualizada localmente.`
          : `${saved.is_secret ? "Segredo" : "Variável"} ${saved.key} salvo — disponível como {{env.${saved.key}}}.`,
      );
      onOpenChange(false);
    },
    onError: (err: Error) => {
      setSubmitError(err.message || "Não foi possível salvar a variável.");
    },
  });

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setKeyError(null);
    setValueError(null);
    setSubmitError(null);

    const trimmedKey = keyName.trim();
    if (!ENV_VAR_KEY_REGEX.test(trimmedKey)) {
      setKeyError(
        "Use apenas letras maiúsculas, números e underscore, iniciando por letra (ex.: MINHA_VAR).",
      );
      return;
    }

    const trimmedVal = valueInput.trim();
    const needsValue = !editing || (editing.is_secret && !isSecret);
    if (needsValue && !trimmedVal) {
      setValueError(
        isSecret
          ? "Informe o valor do segredo (será salvo mascarado como ••••••••)."
          : "Informe o valor da variável.",
      );
      return;
    }

    upsertMutation.mutate();
  };

  const previewKey = ENV_VAR_KEY_REGEX.test(keyName.trim()) ? keyName.trim() : "MINHA_VAR";

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="variable-modal-desc"
          data-testid="variable-secret-modal"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle px-6 py-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
                {isSecret ? (
                  <Lock aria-hidden className="size-4" />
                ) : (
                  <Braces aria-hidden className="size-4" />
                )}
              </span>
              <div>
                <Dialog.Title className="font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                  {editing ? `Editar ${editing.key}` : "Nova variável ou segredo"}
                </Dialog.Title>
                <Dialog.Description
                  id="variable-modal-desc"
                  className="mt-0.5 text-xs text-vt-muted-text"
                >
                  Referencie este valor em agentes e nós do editor como{" "}
                  <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold text-vt-graphite">
                    {`{{env.${previewKey}}}`}
                  </code>
                  .
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de variável">
                <X className="size-4" />
              </VtButton>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
            <div
              data-testid="variable-modal-honesty-notice"
              className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 px-3.5 py-2.5 text-xs text-vt-graphite"
            >
              <div className="flex items-start gap-2">
                <FlaskConical aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-warning" />
                <p>
                  Os valores marcados como segredo ficam mascarados na interface; em produção, são
                  protegidos pelo cofre KMS do backend.
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="var-key-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Nome da chave *
              </label>
              <input
                id="var-key-input"
                type="text"
                value={keyName}
                onChange={(e) => {
                  const normalized = normalizeVariableKeyInput(e.target.value);
                  setKeyName(normalized);
                  if (keyError) setKeyError(null);
                }}
                aria-invalid={keyError ? "true" : undefined}
                placeholder="Ex.: CHAVE_ERP_PRODUCAO"
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
              <p className="text-xs text-vt-muted-text">
                Ex.:{" "}
                <code className="font-mono font-semibold text-vt-graphite">CHAVE_ERP_PRODUCAO</code>{" "}
                — formatado automaticamente em maiúsculas.
              </p>
              {keyError && (
                <p
                  role="alert"
                  data-testid="variable-key-error"
                  className="text-xs font-medium text-vt-danger"
                >
                  {keyError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="var-env-select"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Escopo de ambiente
                </label>
                <VtSelect
                  id="var-env-select"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as VariableEnvironment)}
                >
                  <option value="all">{VARIABLE_ENVIRONMENT_LABELS.all}</option>
                  <option value="production">{VARIABLE_ENVIRONMENT_LABELS.production}</option>
                  <option value="shadow">{VARIABLE_ENVIRONMENT_LABELS.shadow}</option>
                  <option value="draft">{VARIABLE_ENVIRONMENT_LABELS.draft}</option>
                </VtSelect>
              </div>

              <div className="flex items-end">
                <label className="flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-control border border-vt-border-subtle bg-vt-surface-subtle px-3 text-xs font-semibold text-vt-graphite">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck aria-hidden className="size-3.5 text-vt-muted-text" />
                    Armazenar como segredo
                  </span>
                  <Switch
                    data-testid="variable-is-secret-switch"
                    checked={isSecret}
                    onCheckedChange={setIsSecret}
                    aria-label="Armazenar como segredo"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="var-value-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                {isSecret ? "Valor secreto" : "Valor"}{" "}
                {editing && editing.is_secret && isSecret ? "(opcional para rotacionar)" : "*"}
              </label>
              <input
                id="var-value-input"
                type={isSecret ? "password" : "text"}
                autoComplete="off"
                value={valueInput}
                onChange={(e) => {
                  setValueInput(e.target.value);
                  if (valueError) setValueError(null);
                }}
                aria-invalid={valueError ? "true" : undefined}
                placeholder={
                  editing && editing.is_secret && isSecret
                    ? "Deixe vazio para manter o valor mascarado atual"
                    : isSecret
                      ? "Será mascarado imediatamente como ••••••••"
                      : "Ex.: 50 ou controladoria@empresa.com.br"
                }
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
              {valueError && (
                <p role="alert" className="text-xs font-medium text-vt-danger">
                  {valueError}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label
                htmlFor="var-desc-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Descrição operacional
              </label>
              <textarea
                id="var-desc-input"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explique onde e por que esta variável é utilizada nas automações."
                className="w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 text-sm text-vt-graphite placeholder:text-vt-muted-text"
              />
            </div>

            {submitError && (
              <p
                role="alert"
                className="rounded-control bg-vt-danger-bg px-3 py-2 text-xs font-medium text-vt-danger"
              >
                {submitError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle pt-4">
              <VtButton variant="ghost" onClick={() => onOpenChange(false)}>
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                disabled={upsertMutation.isPending}
                data-testid="submit-variable-btn"
              >
                {editing ? "Salvar alterações" : "Criar variável"}
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
