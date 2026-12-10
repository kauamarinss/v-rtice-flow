import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  FlaskConical,
  KeyRound,
  Lock,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useActiveOrgId } from "@/components/vt/session";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import {
  CONNECTION_ENVIRONMENT_LABELS,
  MCP_AUTH_METHOD_LABELS,
  MCP_DATA_CLASSIFICATION_LABELS,
  MCP_TRANSPORT_LABELS,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  ConnectionEnvironment,
  ConnectorConnection,
  McpAuthMethod,
  McpDataClassification,
  McpServerDiscoveryResult,
  McpToolPolicy,
  McpTransportKind,
} from "@/types/verticeApi";
import { McpToolsPolicyTable, type McpToolPolicyRowItem } from "./McpToolsPolicyTable";

export interface ConnectMcpModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (connection: ConnectorConnection) => void;
}

type WizardStep = 1 | 2 | 3 | 4;

const STEP_META: ReadonlyArray<{ step: WizardStep; title: string; short: string }> = [
  { step: 1, title: "Identificação & Endpoint", short: "Endpoint" },
  { step: 2, title: "Autenticação & Descoberta", short: "Descoberta" },
  { step: 3, title: "Ferramentas & Políticas", short: "Políticas" },
  { step: 4, title: "Revisão Final & Salvar", short: "Revisão" },
];

const ENVIRONMENT_OPTIONS: ReadonlyArray<{ value: ConnectionEnvironment; label: string }> = [
  { value: "production", label: "Produção" },
  { value: "shadow", label: "Modo sombra" },
  { value: "draft", label: "Rascunho" },
];

function detectAuthHintFromUrl(url: string): McpAuthMethod {
  const lower = url.toLowerCase();
  if (lower.includes("fiscal") || lower.includes("erp") || lower.includes("sap")) {
    return "secret_ref";
  }
  if (lower.includes("interno") || lower.includes("crm") || lower.includes("oauth")) {
    return "oauth_2_1";
  }
  return "static_header";
}

export function ConnectMcpModal({ open, onOpenChange, onSaved }: ConnectMcpModalProps) {
  const qc = useQueryClient();
  const activeOrgId = useActiveOrgId();

  const [step, setStep] = useState<WizardStep>(1);
  // Passo 1
  const [accountLabel, setAccountLabel] = useState("");
  const [environment, setEnvironment] = useState<ConnectionEnvironment>("shadow");
  const [transport, setTransport] = useState<McpTransportKind>("streamable_http");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [dataClassification, setDataClassification] =
    useState<McpDataClassification>("internal_business");
  const [allowsFiscalPii, setAllowsFiscalPii] = useState(false);

  // Passo 2
  const [authMethod, setAuthMethod] = useState<McpAuthMethod>("oauth_2_1");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [authToken, setAuthToken] = useState("");
  const [secretRef, setSecretRef] = useState("");
  const [discovery, setDiscovery] = useState<McpServerDiscoveryResult | null>(null);

  // Passo 3
  const [policiesByKey, setPoliciesByKey] = useState<Record<string, McpToolPolicy>>({});
  const [stepError, setStepError] = useState<string | null>(null);

  const { data: variables = [] } = useQuery({
    queryKey: queryKeys.variables.list(activeOrgId),
    queryFn: () => getApiClient().listVariables(),
    enabled: open && activeOrgId !== null,
  });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setAccountLabel("");
    setEnvironment("shadow");
    setTransport("streamable_http");
    setEndpointUrl("");
    setDataClassification("internal_business");
    setAllowsFiscalPii(false);
    setAuthMethod("oauth_2_1");
    setAuthHeaderName("Authorization");
    setAuthToken("");
    setSecretRef("");
    setDiscovery(null);
    setPoliciesByKey({});
    setStepError(null);
  }, [open]);

  const detectedAuthHint = useMemo(
    () => (endpointUrl.trim() ? detectAuthHintFromUrl(endpointUrl) : null),
    [endpointUrl],
  );

  const discoverMutation = useMutation({
    mutationFn: () =>
      getApiClient().discoverMcpServer({
        endpoint_url: endpointUrl.trim(),
        transport,
        auth_method: authMethod,
        ...(authMethod === "static_header"
          ? { auth_header_name: authHeaderName.trim() || "Authorization", auth_token: authToken }
          : {}),
        ...(authMethod === "secret_ref" ? { secret_ref: secretRef } : {}),
        allows_fiscal_pii: allowsFiscalPii,
      }),
    onSuccess: (result) => {
      setStepError(null);
      setDiscovery(result);
      // Inicializa políticas em modo fail-closed: leitura habilitada; escrita DESATIVADA até confirmação explícita!
      const initialPolicies: Record<string, McpToolPolicy> = {};
      for (const tool of result.tools) {
        const isWrite = tool.server_risk_hint.writes_external || tool.server_risk_hint.destructive;
        initialPolicies[tool.key] = {
          tool_key: tool.key,
          enabled: !isWrite,
          confirmed_risk_profile: { ...tool.server_risk_hint },
          risk_confirmed_by_admin: !isWrite,
          permission_mode: isWrite ? "propose_with_approval" : "read_only",
          on_input_required: "create_human_pending",
          max_calls_per_run: isWrite ? 5 : 20,
          approved_schema_hash: tool.schema_hash,
          approved_description_hash: tool.description_hash,
          suspension_scope: "none",
          pending_change: null,
        };
      }
      setPoliciesByKey(initialPolicies);
      toast.success(
        `${result.server_name} descoberto: ${result.tools.length} ferramenta(s) encontrada(s).`,
      );
    },
    onError: (err: Error) => {
      setStepError(err.message || "Falha ao autenticar e descobrir ferramentas MCP.");
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha na descoberta MCP.");
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!discovery) throw new Error("Execute a descoberta de ferramentas antes de salvar.");
      return getApiClient().createMcpConnection({
        account_label: accountLabel.trim(),
        environment,
        endpoint_url: endpointUrl.trim(),
        transport,
        auth_method: authMethod,
        ...(authMethod === "static_header"
          ? { auth_header_name: authHeaderName.trim() || "Authorization", auth_token: authToken }
          : {}),
        ...(authMethod === "secret_ref" ? { secret_ref: secretRef } : {}),
        data_classification: dataClassification,
        allows_fiscal_pii: allowsFiscalPii,
        discovery,
        tool_policies: Object.values(policiesByKey),
      });
    },
    onSuccess: async (created) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) }),
        qc.invalidateQueries({ queryKey: queryKeys.variables.all(activeOrgId) }),
      ]);
      toast.success(`Servidor MCP "${created.account_label}" conectado com governança ativa.`);
      onOpenChange(false);
      onSaved?.(created);
    },
    onError: (err: Error) => {
      setStepError(err.message || "Não foi possível salvar a conexão MCP.");
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível salvar o servidor MCP.");
    },
  });

  const policyRows: McpToolPolicyRowItem[] = useMemo(() => {
    if (!discovery) return [];
    return discovery.tools
      .map((tool) => ({
        key: tool.key,
        label: tool.label,
        description: tool.description,
        schema_hash: tool.schema_hash,
        policy: policiesByKey[tool.key]!,
      }))
      .filter((row) => Boolean(row.policy));
  }, [discovery, policiesByKey]);

  const activePolicies = useMemo(
    () => Object.values(policiesByKey).filter((p) => p.enabled),
    [policiesByKey],
  );
  const activeWritePolicies = useMemo(
    () =>
      activePolicies.filter(
        (p) => p.confirmed_risk_profile.writes_external || p.confirmed_risk_profile.destructive,
      ),
    [activePolicies],
  );

  const handleNext = () => {
    setStepError(null);
    if (step === 1) {
      if (!accountLabel.trim()) {
        setStepError("Informe um rótulo de identificação para este servidor MCP.");
        return;
      }
      if (transport === "on_prem_gateway_planned") {
        setStepError("Gateway On-Premise é uma opção futura. Selecione Streamable HTTP.");
        return;
      }
      if (!/^https?:\/\/.+/i.test(endpointUrl.trim())) {
        setStepError("Informe uma URL Streamable HTTP válida (https://…).");
        return;
      }
      if (detectedAuthHint && !discovery) {
        setAuthMethod(detectedAuthHint);
      }
      setStep(2);
      return;
    }

    if (step === 2) {
      if (!discovery) {
        setStepError("Clique em “Autenticar e descobrir ferramentas” antes de prosseguir.");
        return;
      }
      setStep(3);
      return;
    }

    if (step === 3) {
      if (activePolicies.length === 0) {
        setStepError("Habilite ao menos uma ferramenta MCP antes de concluir a configuração.");
        return;
      }
      setStep(4);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="connect-mcp-modal"
          aria-describedby="connect-mcp-description"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-28px)] w-[min(920px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho opaco #FFFFFF */}
          <div className="border-b border-vt-border-subtle bg-vt-surface px-6 py-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-inner-card border border-vt-border-subtle bg-vt-orange-mist text-vt-orange-deep">
                  <Cpu aria-hidden className="size-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                      Servidores MCP · Assistente em 4 passos
                    </span>
                    {isMockMode && (
                      <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[10px] font-semibold text-vt-warning">
                        <FlaskConical aria-hidden className="size-3" />
                        Modo Protótipo (Mocks Locais)
                      </span>
                    )}
                  </div>
                  <Dialog.Title className="mt-0.5 font-brand text-lg font-bold tracking-h2 text-vt-graphite">
                    Conectar Servidor MCP Governado
                  </Dialog.Title>
                  <Dialog.Description
                    id="connect-mcp-description"
                    className="text-xs text-vt-muted-text"
                  >
                    {STEP_META[step - 1]!.title} — descoberta de ferramentas e política fail-closed
                    por schema_hash.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar assistente MCP">
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>

            {/* Indicador de progresso horizontal (4 passos) */}
            <ol
              aria-label="Etapas do assistente MCP"
              data-testid="mcp-wizard-progress"
              className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {STEP_META.map((item) => {
                const isDone = item.step < step;
                const isCurrent = item.step === step;
                return (
                  <li
                    key={item.step}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-[10px] border px-3 py-2 text-xs font-semibold transition-colors",
                      isCurrent
                        ? "border-vt-orange-deep bg-vt-orange-mist/60 text-vt-orange-deep"
                        : isDone
                          ? "border-vt-success/30 bg-vt-success-bg/60 text-vt-success"
                          : "border-vt-border-subtle bg-vt-surface-subtle text-vt-muted-text",
                    )}
                  >
                    <span
                      className={cn(
                        "vt-num flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                        isCurrent
                          ? "bg-vt-orange-deep text-vt-on-accent"
                          : isDone
                            ? "bg-vt-success text-vt-on-accent"
                            : "bg-vt-surface text-vt-muted-text",
                      )}
                    >
                      {isDone ? <Check aria-hidden className="size-3" /> : item.step}
                    </span>
                    <span className="truncate">{item.short}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Corpo rolável 100% opaco */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-vt-surface px-6 py-5">
            {stepError && (
              <div
                role="alert"
                data-testid="mcp-wizard-error"
                className="flex items-start gap-2.5 rounded-inner-card border border-vt-danger/40 bg-vt-danger-bg px-4 py-3 text-xs font-medium text-vt-danger"
              >
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>{stepError}</span>
              </div>
            )}

            {/* ── PASSO 1: Identificação & Endpoint ── */}
            {step === 1 && (
              <div data-testid="mcp-step-1" className="space-y-4">
                <div className="grid grid-cols-1 gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="mcp-account-label"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Rótulo do servidor MCP <span className="text-vt-danger">*</span>
                    </label>
                    <input
                      id="mcp-account-label"
                      data-testid="mcp-label-input"
                      type="text"
                      value={accountLabel}
                      onChange={(e) => {
                        setAccountLabel(e.target.value);
                        setStepError(null);
                      }}
                      placeholder="Ex.: MCP · ERP Fiscal Matriz"
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                    />
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-vt-graphite">Ambiente</p>
                    <SegmentedControl
                      ariaLabel="Ambiente do servidor MCP"
                      value={environment}
                      onChange={setEnvironment}
                      options={ENVIRONMENT_OPTIONS}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface p-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="mcp-transport"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Transporte do protocolo
                      </label>
                      <select
                        id="mcp-transport"
                        value={transport}
                        onChange={(e) => setTransport(e.target.value as McpTransportKind)}
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                      >
                        <option value="streamable_http">
                          {MCP_TRANSPORT_LABELS.streamable_http}
                        </option>
                        <option value="on_prem_gateway_planned">
                          {MCP_TRANSPORT_LABELS.on_prem_gateway_planned}
                        </option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="mcp-data-class"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Classificação de dados permitidos
                      </label>
                      <select
                        id="mcp-data-class"
                        value={dataClassification}
                        onChange={(e) => {
                          const next = e.target.value as McpDataClassification;
                          setDataClassification(next);
                          if (next === "fiscal_pii_restricted") setAllowsFiscalPii(true);
                        }}
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                      >
                        {(
                          Object.keys(MCP_DATA_CLASSIFICATION_LABELS) as McpDataClassification[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {MCP_DATA_CLASSIFICATION_LABELS[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="mcp-endpoint-url"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      URL Streamable HTTP <span className="text-vt-danger">*</span>
                    </label>
                    <input
                      id="mcp-endpoint-url"
                      data-testid="mcp-endpoint-input"
                      type="url"
                      value={endpointUrl}
                      onChange={(e) => {
                        setEndpointUrl(e.target.value);
                        setDiscovery(null);
                        setStepError(null);
                      }}
                      placeholder="https://mcp.erp-fiscal.atlasvarejo.interno/v1/mcp"
                      className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                    />
                    {detectedAuthHint && (
                      <p
                        data-testid="mcp-detected-auth-hint"
                        className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-vt-info"
                      >
                        <KeyRound aria-hidden className="size-3" />
                        Detecção simulada de autenticação:{" "}
                        <strong>{MCP_AUTH_METHOD_LABELS[detectedAuthHint]}</strong>
                      </p>
                    )}
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-vt-border-subtle bg-vt-surface-subtle px-3 py-2 text-xs text-vt-graphite">
                    <input
                      type="checkbox"
                      data-testid="mcp-allows-pii-checkbox"
                      checked={allowsFiscalPii}
                      onChange={(e) => setAllowsFiscalPii(e.target.checked)}
                      className="size-4 rounded border-vt-border-control accent-vt-orange-deep"
                    />
                    <span>
                      <strong>Permite dados fiscais / PII?</strong> Autoriza envio de CNPJ, chaves
                      NF-e e dados pessoais para este servidor MCP sob auditoria.
                    </span>
                  </label>
                </div>
              </div>
            )}

            {/* ── PASSO 2: Autenticação & Descoberta ── */}
            {step === 2 && (
              <div data-testid="mcp-step-2" className="space-y-4">
                <div className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                  <p className="text-xs font-semibold text-vt-graphite">
                    Método de autenticação ({endpointUrl})
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {(["oauth_2_1", "static_header", "secret_ref"] as const).map((method) => (
                      <button
                        key={method}
                        type="button"
                        data-testid={`mcp-auth-option-${method}`}
                        onClick={() => {
                          setAuthMethod(method);
                          setStepError(null);
                        }}
                        className={cn(
                          "rounded-[10px] border px-3 py-2.5 text-left text-xs font-semibold transition-colors",
                          authMethod === method
                            ? "border-vt-orange-deep bg-vt-orange-mist/70 text-vt-orange-deep"
                            : "border-vt-border-subtle bg-vt-surface text-vt-graphite hover:bg-vt-surface-hover",
                        )}
                      >
                        {MCP_AUTH_METHOD_LABELS[method]}
                      </button>
                    ))}
                  </div>

                  {authMethod === "oauth_2_1" && (
                    <p className="rounded-[10px] border border-dashed border-vt-info/45 bg-vt-info-bg/50 px-3 py-2 text-xs text-vt-info">
                      O fluxo OAuth 2.1 com PKCE será conduzido no servidor FastAPI; no Modo
                      Protótipo, a descoberta simula o consentimento e consulta{" "}
                      <code className="font-mono">tools/list</code>.
                    </p>
                  )}

                  {authMethod === "static_header" && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="mcp-header-name"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Nome do cabeçalho
                        </label>
                        <input
                          id="mcp-header-name"
                          type="text"
                          value={authHeaderName}
                          onChange={(e) => setAuthHeaderName(e.target.value)}
                          placeholder="Authorization"
                          className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="mcp-header-token"
                          className="block text-xs font-semibold text-vt-graphite"
                        >
                          Token / API Key <span className="text-vt-danger">*</span>
                        </label>
                        <input
                          id="mcp-header-token"
                          data-testid="mcp-auth-token-input"
                          type="password"
                          value={authToken}
                          onChange={(e) => setAuthToken(e.target.value)}
                          placeholder="Bearer mcp_tok_..."
                          className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                        />
                      </div>
                    </div>
                  )}

                  {authMethod === "secret_ref" && (
                    <div>
                      <label
                        htmlFor="mcp-secret-ref"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Segredo do cofre (/variables) <span className="text-vt-danger">*</span>
                      </label>
                      <select
                        id="mcp-secret-ref"
                        data-testid="mcp-secret-ref-select"
                        value={secretRef}
                        onChange={(e) => setSecretRef(e.target.value)}
                        className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
                      >
                        <option value="">Selecionar segredo no cofre…</option>
                        {variables.map((v) => (
                          <option key={v.id} value={v.key}>
                            {v.key} ({v.is_secret ? "Segredo" : "Variável"} · {v.environment})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="pt-1">
                    <VtButton
                      variant="primary"
                      size="sm"
                      data-testid="mcp-discover-btn"
                      disabled={discoverMutation.isPending}
                      onClick={() => discoverMutation.mutate()}
                    >
                      <SearchCheck aria-hidden className="size-4" />
                      {discoverMutation.isPending
                        ? "Autenticando e descobrindo…"
                        : "Autenticar e descobrir ferramentas"}
                    </VtButton>
                  </div>
                </div>

                {discovery && (
                  <div
                    data-testid="mcp-discovery-result"
                    className="space-y-3 rounded-inner-card border border-vt-success/35 bg-vt-success-bg/45 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-vt-success">
                        <CheckCircle2 aria-hidden className="size-4" />
                        {discovery.server_name} · v{discovery.server_version}
                      </span>
                      <span className="rounded-pill bg-vt-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-vt-graphite">
                        MCP {discovery.protocol_version}
                      </span>
                    </div>
                    <div className="vt-num grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                      <div className="rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5">
                        <span className="text-vt-muted-text">Ferramentas descobertas</span>
                        <p className="mt-0.5 text-base font-bold text-vt-graphite">
                          {discovery.tools.length}
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5">
                        <span className="text-vt-muted-text">Recursos (resources)</span>
                        <p className="mt-0.5 text-base font-bold text-vt-graphite">
                          {discovery.resources_count}
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-vt-border-subtle bg-vt-surface p-2.5">
                        <span className="text-vt-muted-text">Escritas fail-closed</span>
                        <p className="mt-0.5 text-base font-bold text-vt-warning">
                          {discovery.tools.filter((t) => t.server_risk_hint.writes_external).length}
                        </p>
                      </div>
                    </div>
                    <p className="text-[11px] text-vt-muted-text">{discovery.notice}</p>
                  </div>
                )}
              </div>
            )}

            {/* ── PASSO 3: Ferramentas & Políticas de Governança ── */}
            {step === 3 && discovery && (
              <div data-testid="mcp-step-3" className="space-y-3">
                <div className="flex items-start gap-2.5 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-warning">
                  <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <p className="leading-relaxed">
                    <strong>Política Fail-Closed:</strong> os perfis declarados pelo servidor entram
                    marcados como <em>&ldquo;Dica do servidor (confirmar)&rdquo;</em>. Ferramentas
                    de escrita ou destrutivas começam <strong>desativadas</strong> e só podem ser
                    habilitadas após confirmação explícita do administrador.
                  </p>
                </div>

                <McpToolsPolicyTable
                  tools={policyRows}
                  environment={environment}
                  onChangePolicy={(toolKey, nextPolicy) =>
                    setPoliciesByKey((prev) => ({ ...prev, [toolKey]: nextPolicy }))
                  }
                />
              </div>
            )}

            {/* ── PASSO 4: Revisão Final & Salvar ── */}
            {step === 4 && discovery && (
              <div data-testid="mcp-step-4" className="space-y-4">
                <div className="grid grid-cols-1 gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 text-xs sm:grid-cols-2">
                  <div>
                    <span className="text-vt-muted-text">Servidor &amp; Rótulo</span>
                    <p className="mt-0.5 font-semibold text-vt-graphite">
                      {accountLabel} ({discovery.server_name} v{discovery.server_version})
                    </p>
                  </div>
                  <div>
                    <span className="text-vt-muted-text">Ambiente &amp; Autenticação</span>
                    <p className="mt-0.5 font-semibold text-vt-graphite">
                      {CONNECTION_ENVIRONMENT_LABELS[environment]} ·{" "}
                      {MCP_AUTH_METHOD_LABELS[authMethod]}
                    </p>
                  </div>
                  <div>
                    <span className="text-vt-muted-text">Endpoint Streamable HTTP</span>
                    <p className="mt-0.5 break-all font-mono font-medium text-vt-graphite">
                      {endpointUrl}
                    </p>
                  </div>
                  <div>
                    <span className="text-vt-muted-text">Classificação de dados</span>
                    <p className="mt-0.5 font-semibold text-vt-graphite">
                      {MCP_DATA_CLASSIFICATION_LABELS[dataClassification]} ·{" "}
                      {allowsFiscalPii ? "Permite dados fiscais/PII" : "Sem PII fiscal"}
                    </p>
                  </div>
                </div>

                {/* Alertas de governança */}
                <div className="space-y-2">
                  {activeWritePolicies.length > 0 && (
                    <div className="flex items-start gap-2 rounded-inner-card border border-vt-warning/40 bg-vt-warning-bg px-3.5 py-2.5 text-xs text-vt-warning">
                      <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <p>
                        <strong>{activeWritePolicies.length} ferramenta(s) de escrita</strong>{" "}
                        habilitada(s) com confirmação explícita.
                        {environment === "shadow" &&
                          " Em Modo sombra, chamadas de escrita permanecem fisicamente bloqueadas até promoção."}
                      </p>
                    </div>
                  )}
                  <div className="flex items-start gap-2 rounded-inner-card border border-vt-success/30 bg-vt-success-bg/60 px-3.5 py-2.5 text-xs text-vt-success">
                    <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <p>
                      <strong>
                        {activePolicies.length} de {discovery.tools.length} ferramentas
                      </strong>{" "}
                      ficarão imediatamente disponíveis no Editor de Fluxos (bloco &ldquo;Ferramenta
                      MCP&rdquo;) e no Estúdio de Agentes, protegidas por{" "}
                      <code className="font-mono">schema_hash</code>.
                    </p>
                  </div>
                </div>

                {/* Lista resumida das ferramentas ativas */}
                <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-3.5">
                  <p className="mb-2 text-xs font-semibold text-vt-graphite">
                    Ferramentas ativas incluídas nesta conexão
                  </p>
                  <ul className="divide-y divide-vt-border-subtle text-xs">
                    {policyRows
                      .filter((r) => r.policy.enabled)
                      .map((r) => (
                        <li
                          key={r.key}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <div>
                            <span className="font-semibold text-vt-graphite">{r.label}</span>{" "}
                            <code className="font-mono text-[11px] text-vt-muted-text">
                              ({r.key})
                            </code>
                          </div>
                          <div className="vt-num flex items-center gap-2 text-[11px] text-vt-muted-text">
                            <span className="font-mono">{r.schema_hash}</span>
                            <span>·</span>
                            <span>máx. {r.policy.max_calls_per_run}/exec</span>
                          </div>
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* Rodapé opaco com navegação de passos */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
            <VtButton
              variant="ghost"
              disabled={saveMutation.isPending}
              onClick={() => {
                if (step === 1) {
                  onOpenChange(false);
                } else {
                  setStepError(null);
                  setStep((s) => (s - 1) as WizardStep);
                }
              }}
            >
              {step === 1 ? (
                "Cancelar"
              ) : (
                <>
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar
                </>
              )}
            </VtButton>

            {step < 4 ? (
              <VtButton variant="primary" data-testid="mcp-wizard-next-btn" onClick={handleNext}>
                Avançar
                <ArrowRight aria-hidden className="size-4" />
              </VtButton>
            ) : (
              <VtButton
                variant="primary"
                data-testid="mcp-wizard-save-btn"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                <Check aria-hidden className="size-4" />
                {saveMutation.isPending ? "Salvando servidor MCP…" : "Salvar servidor MCP"}
              </VtButton>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
