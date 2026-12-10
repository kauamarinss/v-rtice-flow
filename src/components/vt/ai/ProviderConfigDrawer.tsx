import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Plus,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { EmptyState } from "@/components/vt/EmptyState";
import { DrawerResizeHandle, SegmentedControl, VtButton, VtSelect } from "@/components/vt/surfaces";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import {
  AI_KEY_SCOPE_LABELS,
  AI_PROVIDER_KIND_LABELS,
  centsToBrlInput,
  computeUsagePercentInt,
  formatTokensCompact,
  formatTokensExact,
  getBudgetThresholdTone,
  parseBrlToCents,
} from "@/lib/ai";
import { formatCentsBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type { AiApiKeyScope, AiProviderConfig, AiProviderStatus } from "@/types/verticeApi";

export interface ProviderConfigDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: AiProviderConfig | null;
}

type DrawerTab = "keys" | "models" | "limits";

export function ProviderConfigDrawer({ open, onOpenChange, provider }: ProviderConfigDrawerProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();
  const resizable = useResizableDrawer({ defaultWidth: 680, minWidth: 480, maxWidth: 1280 });
  const [activeTab, setActiveTab] = useState<DrawerTab>("keys");

  // Formulário de nova chave BYOK
  const [keyLabel, setKeyLabel] = useState("");
  const [keyRaw, setKeyRaw] = useState("");
  const [keyScope, setKeyScope] = useState<AiApiKeyScope>("organization");
  const [keyBudgetBrl, setKeyBudgetBrl] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);

  // Formulário de limites e endpoint
  const [displayName, setDisplayName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [budgetBrl, setBudgetBrl] = useState("");
  const [tokenLimitInput, setTokenLimitInput] = useState("");
  const [statusInput, setStatusInput] = useState<AiProviderStatus>("active");
  const [limitsError, setLimitsError] = useState<string | null>(null);

  useEffect(() => {
    if (!provider || !open) return;
    setActiveTab("keys");
    setKeyLabel("");
    setKeyRaw("");
    setKeyScope("organization");
    setKeyBudgetBrl("");
    setKeyError(null);
    setDisplayName(provider.display_name);
    setBaseUrl(provider.base_url ?? "");
    setBudgetBrl(centsToBrlInput(provider.monthly_budget_cents));
    setTokenLimitInput(String(provider.monthly_token_limit));
    setStatusInput(provider.status);
    setLimitsError(null);
  }, [provider, open]);

  const invalidateAi = async () => {
    await qc.invalidateQueries({ queryKey: queryKeys.aiProviders.all(activeOrgId) });
  };

  const addKeyMutation = useMutation({
    mutationFn: (payload: {
      providerId: string;
      label: string;
      raw_key: string;
      scope: AiApiKeyScope;
      monthly_budget_cents: number | null;
    }) =>
      getApiClient().addAiProviderKey(payload.providerId, {
        label: payload.label,
        raw_key: payload.raw_key,
        scope: payload.scope,
        monthly_budget_cents: payload.monthly_budget_cents,
      }),
    onSuccess: async () => {
      setKeyLabel("");
      setKeyRaw("");
      setKeyBudgetBrl("");
      setKeyError(null);
      await invalidateAi();
      toast.success(
        "Chave mascarada adicionada localmente (o segredo completo nunca é armazenado em claro).",
      );
    },
    onError: (err: Error) => {
      setKeyError(err.message || "Não foi possível adicionar a chave.");
    },
  });

  const validateKeyMutation = useMutation({
    mutationFn: ({ providerId, keyId }: { providerId: string; keyId: string }) =>
      getApiClient().validateAiKeyFormat(providerId, keyId),
    onSuccess: async (result) => {
      await invalidateAi();
      if (result.format_valid) {
        toast.success(result.message);
      } else {
        toast.warning(result.message);
      }
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível validar o formato da chave.");
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: ({ providerId, keyId }: { providerId: string; keyId: string }) =>
      getApiClient().revokeAiProviderKey(providerId, keyId),
    onSuccess: async () => {
      await invalidateAi();
      toast.success("Chave revogada e preservada no histórico local de auditoria.");
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível revogar a chave.");
    },
  });

  const setDefaultModelMutation = useMutation({
    mutationFn: ({ providerId, modelId }: { providerId: string; modelId: string }) =>
      getApiClient().setDefaultAiModel(providerId, modelId),
    onSuccess: async (updated) => {
      await invalidateAi();
      toast.success(
        `Modelo padrão da organização atualizado para ${updated.display_name} · ${updated.default_model_id}.`,
      );
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível alterar o modelo padrão.");
    },
  });

  const updateProviderMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      kind: AiProviderConfig["kind"];
      display_name: string;
      base_url: string | null;
      status: AiProviderStatus;
      monthly_budget_cents: number;
      monthly_token_limit: number;
    }) => getApiClient().upsertAiProvider(payload),
    onSuccess: async () => {
      setLimitsError(null);
      await invalidateAi();
      toast.success("Limites e configurações do provedor salvos localmente.");
    },
    onError: (err: Error) => {
      setLimitsError(err.message || "Não foi possível salvar as configurações.");
    },
  });

  if (!provider) return null;

  const isPlanned = provider.status === "planned_local" || provider.kind === "local_self_hosted";
  const activeKeysCount = provider.keys.filter((k) => k.status === "active").length;
  const usagePct = computeUsagePercentInt(
    provider.estimated_spend_cents,
    provider.monthly_budget_cents,
  );
  const budgetTone = getBudgetThresholdTone(
    provider.estimated_spend_cents,
    provider.monthly_budget_cents,
  );

  const handleAddKey = (ev: React.FormEvent) => {
    ev.preventDefault();
    setKeyError(null);

    if (!keyLabel.trim()) {
      setKeyError("Informe um rótulo para identificar esta chave.");
      return;
    }
    if (keyRaw.trim().length < 8) {
      setKeyError("Informe uma chave com pelo menos 8 caracteres para mascaramento.");
      return;
    }

    let parsedBudget: number | null = null;
    if (keyBudgetBrl.trim()) {
      const cents = parseBrlToCents(keyBudgetBrl);
      if (cents === null) {
        setKeyError("Informe um teto mensal válido em R$ (ex.: 1500,00).");
        return;
      }
      parsedBudget = cents;
    }

    addKeyMutation.mutate({
      providerId: provider.id,
      label: keyLabel.trim(),
      raw_key: keyRaw.trim(),
      scope: keyScope,
      monthly_budget_cents: parsedBudget,
    });
  };

  const handleSaveLimits = (ev: React.FormEvent) => {
    ev.preventDefault();
    setLimitsError(null);

    if (!displayName.trim()) {
      setLimitsError("Informe o nome de exibição do provedor.");
      return;
    }
    const parsedBudget = parseBrlToCents(budgetBrl || "0");
    if (parsedBudget === null) {
      setLimitsError("Informe um teto mensal válido em R$ (ex.: 8000,00).");
      return;
    }
    const cleanedTokens = tokenLimitInput.replace(/\D/g, "");
    const parsedTokens = cleanedTokens ? Number.parseInt(cleanedTokens, 10) : 0;
    if (!Number.isInteger(parsedTokens) || parsedTokens < 0) {
      setLimitsError("Informe um limite mensal de tokens inteiro válido.");
      return;
    }

    updateProviderMutation.mutate({
      id: provider.id,
      kind: provider.kind,
      display_name: displayName.trim(),
      base_url: baseUrl.trim() || null,
      status: isPlanned ? "planned_local" : statusInput,
      monthly_budget_cents: parsedBudget,
      monthly_token_limit: parsedTokens,
    });
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          aria-describedby="provider-drawer-desc"
          data-testid="provider-config-drawer"
          style={resizable.drawerStyle}
          className="vt-surface-opaque vt-drawer-panel fixed bottom-0 right-0 top-0 z-50 flex w-full flex-col border-l border-vt-border bg-vt-surface text-vt-graphite shadow-vt-overlay outline-none"
        >
          {resizable.canResize && (
            <DrawerResizeHandle
              handleProps={resizable.handleProps}
              isResizing={resizable.isResizing}
            />
          )}
          {/* Header opaco do Drawer */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="flex min-w-0 items-start gap-3">
              <ProviderLogo
                brandKey={provider.kind}
                name={provider.display_name}
                size="lg"
                className="mt-0.5"
              />
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Dialog.Title className="font-brand text-xl font-bold tracking-h3 text-vt-graphite">
                    {provider.display_name}
                  </Dialog.Title>
                  <StatusBadge kind="ai_provider_status" value={provider.status} />
                  {provider.is_default_provider && (
                    <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-[11px] font-semibold text-vt-ai">
                      <Sparkles aria-hidden className="size-3" />
                      Padrão da organização
                    </span>
                  )}
                </div>
                <Dialog.Description
                  id="provider-drawer-desc"
                  className="text-xs text-vt-muted-text"
                >
                  {AI_PROVIDER_KIND_LABELS[provider.kind]} · Modelo atual:{" "}
                  <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-vt-graphite">
                    {provider.default_model_id}
                  </code>
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton
                size="icon"
                variant="ghost"
                aria-label="Fechar configurações do provedor"
                data-testid="close-provider-drawer-btn"
              >
                <X className="size-4" />
              </VtButton>
            </Dialog.Close>
          </div>

          {/* Aviso UI-HONESTY-01 */}
          <div className="border-b border-vt-border-subtle bg-vt-surface-subtle px-6 py-3">
            <div
              data-testid="drawer-honesty-notice"
              className="flex items-start gap-2 text-xs text-vt-muted-text"
            >
              <FlaskConical aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-warning" />
              <p>
                {isPlanned ? (
                  <>
                    <strong className="text-vt-graphite">Suporte planejado / Self-hosted:</strong>{" "}
                    modelos locais (vLLM / Ollama) estarão disponíveis quando o gateway de
                    inferência do backend for conectado.
                  </>
                ) : (
                  <>
                    <strong className="text-vt-graphite">
                      {isMockMode ? "Modo Protótipo (Mocks Locais):" : "Governança BYOK:"}
                    </strong>{" "}
                    verificação apenas de formato local — validação real na API do provedor ocorrerá
                    no backend. Apenas o preview mascarado da chave é armazenado.
                  </>
                )}
              </p>
            </div>
          </div>

          {/* Abas do Drawer */}
          <div className="border-b border-vt-border-subtle bg-vt-surface px-6 py-3">
            <SegmentedControl
              ariaLabel="Seções do provedor de IA"
              value={activeTab}
              onChange={setActiveTab}
              className="w-full"
              options={[
                { value: "keys", label: "Chaves de API", badge: activeKeysCount },
                { value: "models", label: "Modelos", badge: provider.available_models.length },
                { value: "limits", label: "Limites & Endpoint" },
              ]}
            />
          </div>

          {/* Conteúdo rolável 100% opaco */}
          <div className="flex-1 space-y-6 overflow-y-auto bg-vt-surface px-6 py-5">
            {activeTab === "keys" && (
              <div className="space-y-5">
                {!isPlanned && (
                  <form
                    onSubmit={handleAddKey}
                    data-testid="add-api-key-form"
                    className="space-y-3.5 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-brand text-sm font-semibold text-vt-graphite">
                        Adicionar nova chave BYOK
                      </h3>
                      <span className="text-[11px] font-medium text-vt-muted-text">
                        Salva apenas mascarada
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="ai-key-label"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Rótulo da chave *
                        </label>
                        <input
                          id="ai-key-label"
                          type="text"
                          value={keyLabel}
                          onChange={(e) => setKeyLabel(e.target.value)}
                          placeholder="Ex.: Chave Financeiro Produção"
                          className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="ai-key-scope"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Escopo de uso
                        </label>
                        <VtSelect
                          id="ai-key-scope"
                          value={keyScope}
                          onChange={(e) => setKeyScope(e.target.value as AiApiKeyScope)}
                        >
                          <option value="organization">{AI_KEY_SCOPE_LABELS.organization}</option>
                          <option value="agent_override">
                            {AI_KEY_SCOPE_LABELS.agent_override}
                          </option>
                          <option value="workflow_override">
                            {AI_KEY_SCOPE_LABELS.workflow_override}
                          </option>
                        </VtSelect>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="ai-key-raw"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Chave de API (demonstração) *
                        </label>
                        <input
                          id="ai-key-raw"
                          type="password"
                          autoComplete="off"
                          value={keyRaw}
                          onChange={(e) => setKeyRaw(e.target.value)}
                          placeholder={
                            provider.kind === "anthropic"
                              ? "sk-ant-demo-..."
                              : provider.kind === "google_gemini"
                                ? "AIzaDemoKey..."
                                : provider.kind === "openrouter"
                                  ? "sk-or-v1-..."
                                  : "sk-proj-demo-..."
                          }
                          className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:text-vt-muted-text"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="ai-key-budget"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Teto mensal da chave (R$, opcional)
                        </label>
                        <input
                          id="ai-key-budget"
                          type="text"
                          inputMode="decimal"
                          value={keyBudgetBrl}
                          onChange={(e) => setKeyBudgetBrl(e.target.value)}
                          placeholder="Ex.: 2500,00"
                          className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
                        />
                      </div>
                    </div>

                    {keyError && (
                      <p
                        role="alert"
                        className="rounded-control bg-vt-danger-bg px-3 py-2 text-xs font-medium text-vt-danger"
                      >
                        {keyError}
                      </p>
                    )}

                    <div className="flex items-center justify-end">
                      <VtButton
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={addKeyMutation.isPending}
                        data-testid="submit-add-api-key-btn"
                      >
                        <Plus aria-hidden className="size-3.5" />
                        Adicionar chave mascarada
                      </VtButton>
                    </div>
                  </form>
                )}

                {/* Lista de chaves cadastradas */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                      Chaves registradas ({provider.keys.length})
                    </h3>
                    <span className="vt-num text-xs text-vt-muted-text">
                      {activeKeysCount} {activeKeysCount === 1 ? "ativa" : "ativas"}
                    </span>
                  </div>

                  {provider.keys.length === 0 ? (
                    <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface">
                      <EmptyState
                        icon={KeyRound}
                        title={
                          isPlanned ? "Provedor em suporte planejado" : "Nenhuma chave cadastrada"
                        }
                        description={
                          isPlanned
                            ? "A configuração de chaves e endpoints locais vLLM/Ollama será habilitada junto ao backend."
                            : "Adicione ao menos uma chave mascarada acima para habilitar este provedor na organização."
                        }
                        className="py-10"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {provider.keys.map((keyItem) => {
                        const isRevoked = keyItem.status === "revoked";
                        return (
                          <div
                            key={keyItem.id}
                            data-testid={`api-key-row-${keyItem.id}`}
                            className={cn(
                              "rounded-inner-card border p-4 transition-colors",
                              isRevoked
                                ? "border-vt-border-subtle bg-vt-surface-subtle/70 opacity-85"
                                : "border-vt-border-subtle bg-vt-surface",
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-vt-graphite">
                                    {keyItem.label}
                                  </p>
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-[11px] font-semibold",
                                      isRevoked
                                        ? "bg-vt-disabled-bg text-vt-muted-text"
                                        : "bg-vt-success-bg text-vt-success",
                                    )}
                                  >
                                    {isRevoked ? (
                                      <Ban aria-hidden className="size-3" />
                                    ) : (
                                      <CheckCircle2 aria-hidden className="size-3" />
                                    )}
                                    {isRevoked ? "Revogada" : "Ativa (demo)"}
                                  </span>
                                  <span className="rounded-pill border border-vt-border-subtle bg-vt-surface-subtle px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                                    {AI_KEY_SCOPE_LABELS[keyItem.scope]}
                                  </span>
                                </div>
                                <p
                                  data-testid={`api-key-masked-${keyItem.id}`}
                                  className="mt-1 font-mono text-xs font-semibold text-vt-graphite"
                                >
                                  {keyItem.masked_key}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {!isRevoked && (
                                  <>
                                    <VtButton
                                      size="sm"
                                      variant="secondary"
                                      data-testid={`validate-key-btn-${keyItem.id}`}
                                      disabled={validateKeyMutation.isPending}
                                      onClick={() =>
                                        validateKeyMutation.mutate({
                                          providerId: provider.id,
                                          keyId: keyItem.id,
                                        })
                                      }
                                    >
                                      <ShieldCheck aria-hidden className="size-3.5" />
                                      Validar formato (simulação)
                                    </VtButton>
                                    <VtButton
                                      size="sm"
                                      variant="ghost"
                                      data-testid={`revoke-key-btn-${keyItem.id}`}
                                      disabled={revokeKeyMutation.isPending}
                                      onClick={() =>
                                        revokeKeyMutation.mutate({
                                          providerId: provider.id,
                                          keyId: keyItem.id,
                                        })
                                      }
                                      className="text-vt-danger hover:bg-vt-danger-bg hover:text-vt-danger"
                                    >
                                      <Ban aria-hidden className="size-3.5" />
                                      Revogar
                                    </VtButton>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 rounded-control bg-vt-surface-subtle px-3 py-2 text-xs sm:grid-cols-3">
                              <div>
                                <span className="block text-[11px] text-vt-muted-text">
                                  Gasto est. (30d)
                                </span>
                                <span className="vt-num font-semibold text-vt-graphite">
                                  {formatCentsBRL(keyItem.estimated_spend_cents)}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] text-vt-muted-text">
                                  Teto da chave
                                </span>
                                <span className="vt-num font-semibold text-vt-graphite">
                                  {keyItem.monthly_budget_cents !== null
                                    ? formatCentsBRL(keyItem.monthly_budget_cents)
                                    : "Herda do provedor"}
                                </span>
                              </div>
                              <div>
                                <span className="block text-[11px] text-vt-muted-text">
                                  Última checagem
                                </span>
                                <span className="vt-num font-medium text-vt-graphite">
                                  {formatDateTime(keyItem.last_checked_at)}
                                </span>
                              </div>
                            </div>

                            {keyItem.last_check_note && (
                              <p
                                data-testid={`api-key-note-${keyItem.id}`}
                                className="mt-2 text-[11px] leading-relaxed text-vt-muted-text"
                              >
                                {keyItem.last_check_note}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "models" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-brand text-sm font-semibold text-vt-graphite">
                      Catálogo comparativo de modelos
                    </h3>
                    <p className="text-xs text-vt-muted-text">
                      Custos estimados em R$ por 1 milhão de tokens (aritmética inteira exata em
                      centavos).
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-inner-card border border-vt-border-subtle">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead className="bg-vt-surface-subtle text-[11px] uppercase tracking-caps text-vt-muted-text">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Modelo</th>
                        <th className="px-3 py-2.5 font-semibold">Janela</th>
                        <th className="px-3 py-2.5 font-semibold">Entrada / Saída (1M)</th>
                        <th className="px-3 py-2.5 font-semibold">Recursos</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Padrão</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                      {provider.available_models.map((model) => {
                        const isOrgDefault =
                          provider.is_default_provider && provider.default_model_id === model.id;
                        return (
                          <tr
                            key={model.id}
                            data-testid={`model-row-${model.id}`}
                            className={cn(
                              "transition-colors",
                              isOrgDefault ? "bg-vt-ai-bg/35" : "hover:bg-vt-surface-subtle/60",
                            )}
                          >
                            <td className="px-4 py-3">
                              <p className="font-semibold text-vt-graphite">{model.label}</p>
                              <code className="font-mono text-[11px] text-vt-muted-text">
                                {model.id}
                              </code>
                            </td>
                            <td className="vt-num whitespace-nowrap px-3 py-3 font-medium text-vt-graphite">
                              {formatTokensCompact(model.context_window_tokens)}
                            </td>
                            <td className="vt-num whitespace-nowrap px-3 py-3 text-vt-graphite">
                              {model.input_cost_per_1m_cents === 0 &&
                              model.output_cost_per_1m_cents === 0 ? (
                                <span className="text-vt-muted-text">Infra própria</span>
                              ) : (
                                <>
                                  <span>{formatCentsBRL(model.input_cost_per_1m_cents)}</span>
                                  <span className="text-vt-muted-text"> / </span>
                                  <span>{formatCentsBRL(model.output_cost_per_1m_cents)}</span>
                                </>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                {model.supports_tools && (
                                  <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[10px] font-semibold text-vt-graphite">
                                    <Wrench aria-hidden className="size-2.5" />
                                    Tools
                                  </span>
                                )}
                                {model.supports_json_schema && (
                                  <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 font-mono text-[10px] font-semibold text-vt-graphite">
                                    JSON
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              {isOrgDefault ? (
                                <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-1 text-[11px] font-semibold text-vt-ai">
                                  <Sparkles aria-hidden className="size-3" />
                                  Padrão ativo
                                </span>
                              ) : (
                                <VtButton
                                  size="sm"
                                  variant="secondary"
                                  disabled={isPlanned || setDefaultModelMutation.isPending}
                                  data-testid={`set-default-model-${model.id}`}
                                  onClick={() =>
                                    setDefaultModelMutation.mutate({
                                      providerId: provider.id,
                                      modelId: model.id,
                                    })
                                  }
                                >
                                  Definir padrão
                                </VtButton>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "limits" && (
              <form onSubmit={handleSaveLimits} className="space-y-4">
                {/* Indicador atual de consumo vs teto */}
                {!isPlanned && provider.monthly_budget_cents > 0 && (
                  <div
                    className={cn(
                      "rounded-inner-card border p-4",
                      budgetTone === "danger"
                        ? "border-vt-danger/35 bg-vt-danger-bg/60"
                        : budgetTone === "warning"
                          ? "border-vt-warning/35 bg-vt-warning-bg/60"
                          : "border-vt-border-subtle bg-vt-surface-subtle",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-vt-graphite">
                        Consumo financeiro estimado (30d)
                      </span>
                      <span
                        className={cn(
                          "vt-num font-bold",
                          budgetTone === "danger"
                            ? "text-vt-danger"
                            : budgetTone === "warning"
                              ? "text-vt-warning"
                              : "text-vt-graphite",
                        )}
                      >
                        {formatCentsBRL(provider.estimated_spend_cents)} /{" "}
                        {formatCentsBRL(provider.monthly_budget_cents)} ({usagePct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-pill bg-vt-surface">
                      <div
                        className={cn(
                          "h-full rounded-pill transition-[width] duration-300",
                          budgetTone === "danger"
                            ? "bg-vt-danger"
                            : budgetTone === "warning"
                              ? "bg-vt-warning"
                              : "bg-vt-graphite",
                        )}
                        style={{ width: `${Math.min(100, usagePct)}%` }}
                      />
                    </div>
                    {budgetTone !== "ok" && (
                      <p
                        className={cn(
                          "mt-2 flex items-center gap-1.5 text-xs font-medium",
                          budgetTone === "danger" ? "text-vt-danger" : "text-vt-warning",
                        )}
                      >
                        <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                        {budgetTone === "danger"
                          ? "Teto mensal atingido (100%+) — aumente o orçamento ou direcione para fallback."
                          : "Alerta preventivo: gasto estimado atingiu 80% ou mais do teto mensal."}
                      </p>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label
                      htmlFor="provider-display-name"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Nome de exibição *
                    </label>
                    <input
                      id="provider-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label
                      htmlFor="provider-base-url"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Base URL (opcional — OpenRouter, proxies ou self-hosted)
                    </label>
                    <input
                      id="provider-base-url"
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.exemplo.com/v1"
                      className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:text-vt-muted-text"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="provider-monthly-budget"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Teto mensal em R$ (armazenado em centavos)
                    </label>
                    <input
                      id="provider-monthly-budget"
                      type="text"
                      inputMode="decimal"
                      value={budgetBrl}
                      onChange={(e) => setBudgetBrl(e.target.value)}
                      placeholder="8000,00"
                      className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="provider-token-limit"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Limite mensal de tokens (inteiro)
                    </label>
                    <input
                      id="provider-token-limit"
                      type="text"
                      inputMode="numeric"
                      value={tokenLimitInput}
                      onChange={(e) => setTokenLimitInput(e.target.value)}
                      className="vt-num h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                    <p className="vt-num text-[11px] text-vt-muted-text">
                      Consumido (30d): {formatTokensExact(provider.estimated_tokens_30d)} tokens
                    </p>
                  </div>

                  {!isPlanned && (
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="provider-status-select"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Status operacional (simulado)
                      </label>
                      <VtSelect
                        id="provider-status-select"
                        value={statusInput}
                        onChange={(e) => setStatusInput(e.target.value as AiProviderStatus)}
                      >
                        <option value="active">Ativo</option>
                        <option value="degraded">Degradado</option>
                        <option value="disabled">Desativado</option>
                      </VtSelect>
                    </div>
                  )}
                </div>

                {limitsError && (
                  <p
                    role="alert"
                    className="rounded-control bg-vt-danger-bg px-3 py-2 text-xs font-medium text-vt-danger"
                  >
                    {limitsError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <VtButton
                    type="submit"
                    variant="primary"
                    disabled={updateProviderMutation.isPending}
                    data-testid="save-provider-limits-btn"
                  >
                    Salvar limites e configurações
                  </VtButton>
                </div>
              </form>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
