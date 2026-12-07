import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FlaskConical, X } from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useOptionalSession } from "@/components/vt/session";
import { VtButton } from "@/components/vt/surfaces";
import {
  AI_PROVIDER_KIND_LABELS,
  AI_PROVIDER_KIND_ORDER,
  AI_PROVIDER_KIND_SUBTITLES,
  centsToBrlInput,
  parseBrlToCents,
} from "@/lib/ai";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { AiProviderConfig, AiProviderKind } from "@/types/verticeApi";

export interface AddProviderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingProviders: AiProviderConfig[];
  onConfigured?: (provider: AiProviderConfig) => void;
}

export function AddProviderModal({
  open,
  onOpenChange,
  existingProviders,
  onConfigured,
}: AddProviderModalProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;
  const [kind, setKind] = useState<AiProviderKind>("openrouter");
  const [displayName, setDisplayName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [budgetBrl, setBudgetBrl] = useState("3000,00");
  const [tokenLimit, setTokenLimit] = useState("50000000");
  const [initialKeyLabel, setInitialKeyLabel] = useState("");
  const [initialKeyRaw, setInitialKeyRaw] = useState("");
  const [error, setError] = useState<string | null>(null);

  const matchingExisting = existingProviders.find((p) => p.kind === kind);
  const isPlanned = kind === "local_self_hosted";

  useEffect(() => {
    if (!open) return;
    const disabledProvider = existingProviders.find((p) => p.status === "disabled");
    const defaultKind = disabledProvider?.kind ?? "openai";
    setKind(defaultKind);
    setInitialKeyLabel("");
    setInitialKeyRaw("");
    setError(null);
  }, [open, existingProviders]);

  useEffect(() => {
    if (!open) return;
    const existing = existingProviders.find((p) => p.kind === kind);
    setDisplayName(existing?.display_name ?? AI_PROVIDER_KIND_LABELS[kind]);
    setBaseUrl(
      existing?.base_url ??
        (kind === "openrouter"
          ? "https://openrouter.ai/api/v1"
          : kind === "deepseek"
            ? "https://api.deepseek.com/v1"
            : ""),
    );
    setBudgetBrl(centsToBrlInput(existing?.monthly_budget_cents ?? 300_000));
    setTokenLimit(String(existing?.monthly_token_limit ?? 50_000_000));
    setError(null);
  }, [kind, open, existingProviders]);

  const configureMutation = useMutation({
    mutationFn: async () => {
      const parsedBudget = parseBrlToCents(budgetBrl || "0");
      if (parsedBudget === null) {
        throw new Error("Informe um orçamento mensal válido em R$ (ex.: 3000,00).");
      }
      const cleanedTokens = tokenLimit.replace(/\D/g, "");
      const parsedTokens = cleanedTokens ? Number.parseInt(cleanedTokens, 10) : 0;

      const saved = await getApiClient().upsertAiProvider({
        ...(matchingExisting ? { id: matchingExisting.id } : {}),
        kind,
        display_name: displayName.trim(),
        base_url: baseUrl.trim() || null,
        status: isPlanned ? "planned_local" : "active",
        monthly_budget_cents: parsedBudget,
        monthly_token_limit: parsedTokens,
      });

      if (!isPlanned && initialKeyRaw.trim()) {
        return getApiClient().addAiProviderKey(saved.id, {
          label: initialKeyLabel.trim() || `Chave ${saved.display_name}`,
          raw_key: initialKeyRaw.trim(),
          scope: "organization",
          monthly_budget_cents: null,
        });
      }
      return saved;
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: queryKeys.aiProviders.all(activeOrgId) });
      toast.success(`Provedor "${saved.display_name}" configurado localmente (Modo Protótipo).`);
      onOpenChange(false);
      onConfigured?.(saved);
    },
    onError: (err: Error) => {
      setError(err.message || "Não foi possível configurar o provedor.");
    },
  });

  const handleSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError("Informe o nome de exibição do provedor.");
      return;
    }
    if (!isPlanned && initialKeyRaw.trim() && initialKeyRaw.trim().length < 8) {
      setError("A chave inicial deve ter pelo menos 8 caracteres para mascaramento.");
      return;
    }
    configureMutation.mutate();
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="add-provider-modal-desc"
          data-testid="add-provider-modal"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle px-6 py-5">
            <div className="flex items-start gap-3">
              <ProviderLogo
                brandKey={kind}
                name={displayName || AI_PROVIDER_KIND_LABELS[kind]}
                size="md"
                className="mt-0.5"
              />
              <div>
                <Dialog.Title className="font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                  Configurar provedor de IA (BYOK)
                </Dialog.Title>
                <Dialog.Description
                  id="add-provider-modal-desc"
                  className="mt-0.5 text-xs text-vt-muted-text"
                >
                  Ative um provedor da organização, defina o teto mensal em R$ e registre uma chave
                  mascarada opcional.
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de provedor">
                <X className="size-4" />
              </VtButton>
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
            <div className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 px-3.5 py-2.5 text-xs text-vt-graphite">
              <div className="flex items-start gap-2">
                <FlaskConical aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-warning" />
                <p>
                  <strong>Modo Protótipo (Mocks Locais):</strong> nenhuma chamada real é feita às
                  APIs de IA. Chaves são armazenadas apenas em formato mascarado no navegador.
                </p>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="modal-provider-kind"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Provedor de modelos
              </label>
              <select
                id="modal-provider-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as AiProviderKind)}
                className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              >
                {AI_PROVIDER_KIND_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {AI_PROVIDER_KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-vt-muted-text">{AI_PROVIDER_KIND_SUBTITLES[kind]}</p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="modal-provider-name"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Nome de exibição *
                </label>
                <input
                  id="modal-provider-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
              </div>

              {(kind === "openrouter" || kind === "deepseek" || kind === "local_self_hosted") && (
                <div className="space-y-1 sm:col-span-2">
                  <label
                    htmlFor="modal-provider-url"
                    className="block text-xs font-semibold text-vt-graphite"
                  >
                    Base URL (endpoint compatível)
                  </label>
                  <input
                    id="modal-provider-url"
                    type="url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://openrouter.ai/api/v1"
                    className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="modal-provider-budget"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Teto mensal em R$
                </label>
                <input
                  id="modal-provider-budget"
                  type="text"
                  inputMode="decimal"
                  disabled={isPlanned}
                  value={budgetBrl}
                  onChange={(e) => setBudgetBrl(e.target.value)}
                  className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite disabled:bg-vt-disabled-bg"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="modal-provider-tokens"
                  className="block text-xs font-semibold text-vt-graphite"
                >
                  Limite mensal de tokens
                </label>
                <input
                  id="modal-provider-tokens"
                  type="text"
                  inputMode="numeric"
                  value={tokenLimit}
                  onChange={(e) => setTokenLimit(e.target.value)}
                  className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                />
              </div>
            </div>

            {!isPlanned && (
              <div className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
                <p className="text-xs font-semibold text-vt-graphite">
                  Adicionar chave inicial (opcional)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label="Rótulo da chave inicial"
                    value={initialKeyLabel}
                    onChange={(e) => setInitialKeyLabel(e.target.value)}
                    placeholder="Ex.: Chave Produção"
                    className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite"
                  />
                  <input
                    type="password"
                    aria-label="Chave inicial de API"
                    value={initialKeyRaw}
                    onChange={(e) => setInitialKeyRaw(e.target.value)}
                    placeholder="sk-..."
                    className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                  />
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-control bg-vt-danger-bg px-3 py-2 text-xs font-medium text-vt-danger"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle pt-4">
              <VtButton variant="ghost" onClick={() => onOpenChange(false)}>
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                disabled={configureMutation.isPending}
                data-testid="submit-configure-provider-btn"
              >
                {isPlanned ? "Salvar anotação local" : "Salvar provedor"}
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
