import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileKey2,
  FlaskConical,
  KeyRound,
  Link2,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { useActiveOrgId } from "@/components/vt/session";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  connectionNeedsReauth,
  getConnectorIcon,
  isValidHttpsOAuthUrl,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import {
  VerticeApiError,
  type ConnectionEnvironment,
  type ConnectionTestResult,
  type ConnectorConnection,
  type ConnectorDefinition,
  type OAuthInitiationResult,
} from "@/types/verticeApi";

export interface ConnectAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connector: ConnectorDefinition;
  /** Lista opcional de conectores alternáveis (ex.: atalho "+ Conector personalizado"). */
  switchableConnectors?: ConnectorDefinition[];
  onSelectConnectorSlug?: (slug: string) => void;
  /** Quando informado, abre o modal em modo de edição da conexão existente. */
  initialConnection?: ConnectorConnection | null;
  onSaved?: (connection: ConnectorConnection) => void;
}

const ENVIRONMENT_OPTIONS: ReadonlyArray<{ value: ConnectionEnvironment; label: string }> = [
  { value: "production", label: "Produção" },
  { value: "shadow", label: "Modo sombra" },
  { value: "draft", label: "Rascunho" },
];

export function ConnectAccountModal({
  open,
  onOpenChange,
  connector,
  switchableConnectors,
  onSelectConnectorSlug,
  initialConnection = null,
  onSaved,
}: ConnectAccountModalProps) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const activeOrgId = useActiveOrgId();
  const isEditing = Boolean(initialConnection);
  const Icon = getConnectorIcon(connector.icon_key);

  const [accountLabel, setAccountLabel] = useState("");
  const [environment, setEnvironment] = useState<ConnectionEnvironment>("shadow");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [credentialExpiresAt, setCredentialExpiresAt] = useState("");
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  // Estado da Etapa 2 do fluxo OAuth 2.0 (após criar como `pending_authorization`)
  const [oauthStep, setOauthStep] = useState<{
    connection: ConnectorConnection;
    initiation: OAuthInitiationResult;
  } | null>(null);

  const hasSecretRefField = connector.config_fields.some((f) => f.type === "secret_ref");
  const hasCertificateField = connector.config_fields.some((f) => f.type === "certificate");

  const { data: variables = [] } = useQuery({
    queryKey: queryKeys.variables.list(activeOrgId),
    queryFn: () => getApiClient().listVariables(),
    enabled: open && activeOrgId !== null && hasSecretRefField,
  });

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setRevealedSecrets({});
    setTestResult(null);
    setOauthStep(null);

    if (initialConnection) {
      setAccountLabel(initialConnection.account_label);
      setEnvironment(initialConnection.environment);
      setSelectedScopes(
        initialConnection.scopes.length > 0 ? [...initialConnection.scopes] : [...connector.scopes],
      );
      setCredentialExpiresAt(
        initialConnection.credential_expires_at
          ? initialConnection.credential_expires_at.slice(0, 10)
          : "",
      );
      const initialFields: Record<string, string> = {};
      for (const field of connector.config_fields) {
        if (field.type === "secret") {
          initialFields[field.key] = "";
        } else if (field.type === "boolean") {
          initialFields[field.key] = initialConnection.config_summary[field.key] ?? "false";
        } else {
          initialFields[field.key] =
            initialConnection.config_summary[field.key] ??
            (field.type === "select" ? (field.options?.[0] ?? "") : "");
        }
      }
      setConfigValues(initialFields);
    } else {
      setAccountLabel("");
      setEnvironment("shadow");
      setSelectedScopes([...connector.scopes]);
      setCredentialExpiresAt("");
      const defaults: Record<string, string> = {};
      for (const field of connector.config_fields) {
        if (field.type === "select") {
          defaults[field.key] = field.options?.[0] ?? "";
        } else if (field.type === "boolean") {
          defaults[field.key] = "false";
        } else {
          defaults[field.key] = "";
        }
      }
      setConfigValues(defaults);
    }
  }, [open, connector, initialConnection]);

  const toExpiresIso = (): string | null => {
    const trimmed = credentialExpiresAt.trim();
    if (!trimmed) return null;
    return trimmed.includes("T") ? trimmed : `${trimmed}T23:59:59Z`;
  };

  const testBeforeSaveMutation = useMutation({
    mutationFn: async () => {
      const api = getApiClient();
      return api.testConnection({
        connector_slug: connector.slug,
        account_label: accountLabel.trim() || connector.name,
        environment,
        scopes: selectedScopes,
        config_values: configValues,
        credential_expires_at: toExpiresIso(),
      });
    },
    onSuccess: (result) => {
      setTestResult(result);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Falha ao executar pré-teste de conexão.");
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const api = getApiClient();
      if (initialConnection) {
        const patchConfig: Record<string, string> = {};
        for (const field of connector.config_fields) {
          const val = (configValues[field.key] ?? "").trim();
          if (field.type === "secret" && !val) continue;
          patchConfig[field.key] = val;
        }
        const updated = await api.updateConnection(initialConnection.id, {
          account_label: accountLabel.trim(),
          environment,
          scopes: selectedScopes,
          config_values: patchConfig,
          credential_expires_at: toExpiresIso(),
        });
        return { connection: updated, oauthInitiation: null as OAuthInitiationResult | null };
      }

      const created = await api.createConnection({
        connector_slug: connector.slug,
        account_label: accountLabel.trim(),
        environment,
        scopes: selectedScopes,
        config_values: configValues,
        credential_expires_at: toExpiresIso(),
      });

      if (connector.auth_type === "oauth2") {
        const initiation = await api.initiateConnectionOAuth(created.id);
        return { connection: created, oauthInitiation: initiation };
      }
      return { connection: created, oauthInitiation: null as OAuthInitiationResult | null };
    },
    onSuccess: ({ connection, oauthInitiation }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.variables.all(activeOrgId) });

      if (oauthInitiation) {
        setOauthStep({ connection, initiation: oauthInitiation });
        if (!isMockMode) {
          if (!isValidHttpsOAuthUrl(oauthInitiation.authorization_url)) {
            toast.error(
              "URL de autorização OAuth inválida: somente endereços HTTPS são permitidos.",
            );
            return;
          }
          window.location.assign(oauthInitiation.authorization_url);
          return;
        }
        toast.info(
          `Conta "${connection.account_label}" criada como Aguardando autorização. Conclua a etapa 2 do OAuth.`,
        );
        return;
      }

      toast.success(
        isEditing
          ? `Conta "${connection.account_label}" atualizada.`
          : `Conta "${connection.account_label}" conectada.`,
      );
      onOpenChange(false);
      onSaved?.(connection);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      if (err instanceof VerticeApiError && err.fieldErrors.length > 0) {
        const mapped: Record<string, string> = {};
        for (const fe of err.fieldErrors) {
          mapped[fe.field] = fe.message;
        }
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
      toast.error(err.message || "Não foi possível salvar a conexão.");
    },
  });

  // Exclusivo para reautorização manual de conexão existente (nunca usado na conclusão OAuth).
  const reauthorizeMutation = useMutation({
    mutationFn: async (connectionId: string) => getApiClient().reauthorizeConnection(connectionId),
    onSuccess: (reauthorized) => {
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      toast.success(`Conta "${reauthorized.account_label}" reautorizada e ativa.`);
      onOpenChange(false);
      onSaved?.(reauthorized);
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível reautorizar a conexão.");
    },
  });

  const handleContinueOAuth = () => {
    if (!oauthStep) return;
    const targetUrl = oauthStep.initiation.authorization_url;
    if (!isMockMode) {
      if (!isValidHttpsOAuthUrl(targetUrl)) {
        toast.error("URL de autorização OAuth inválida: somente endereços HTTPS são permitidos.");
        return;
      }
      window.location.assign(targetUrl);
      return;
    }

    setOauthStep(null);
    onOpenChange(false);

    try {
      const parsed = new URL(targetUrl, window.location.origin);
      if (parsed.pathname === "/integrations/oauth/callback") {
        const code = parsed.searchParams.get("code") ?? undefined;
        const state = parsed.searchParams.get("state") ?? undefined;
        const error = parsed.searchParams.get("error") ?? undefined;
        void navigate({
          to: "/integrations/oauth/callback",
          search: {
            ...(code ? { code } : {}),
            ...(state ? { state } : {}),
            ...(error ? { error } : {}),
          },
        });
        return;
      }
    } catch {
      // Fallback abaixo
    }

    void navigate({ href: targetUrl });
  };

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope],
    );
  };

  const handleFieldChange = (key: string, value: string) => {
    setConfigValues((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};
    if (!accountLabel.trim()) {
      errors["account_label"] =
        "Informe um rótulo para diferenciar esta conta (ex.: Financeiro, Matriz SP).";
    }

    for (const field of connector.config_fields) {
      const val = (configValues[field.key] ?? "").trim();
      const secretAlreadyConfigured =
        isEditing &&
        field.type === "secret" &&
        Boolean(initialConnection?.config_summary[field.key]);

      if (field.required && !val && !secretAlreadyConfigured) {
        errors[field.key] = `Campo obrigatório: preencha "${field.label}".`;
        continue;
      }

      if (field.type === "url" && val && !/^https?:\/\/.+/i.test(val)) {
        errors[field.key] = "Informe uma URL válida iniciando com http:// ou https://.";
      } else if (field.type === "number" && val && !/^-?\d+$/.test(val)) {
        errors[field.key] = "Informe um número inteiro válido.";
      } else if (field.type === "json" && val) {
        try {
          JSON.parse(val);
        } catch {
          errors[field.key] = "Informe um objeto ou array JSON válido.";
        }
      }
    }

    if (
      connector.auth_type === "oauth2" &&
      connector.scopes.length > 0 &&
      selectedScopes.length === 0
    ) {
      errors["scopes"] = "Selecione pelo menos um escopo para continuar.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (connector.availability === "planned") return;
    if (!validateForm()) return;
    saveMutation.mutate();
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="connect-account-modal"
          aria-describedby="connect-account-description"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(700px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          {/* Cabeçalho 100% opaco */}
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="flex items-start gap-3">
              <ProviderLogo
                brandKey={connector.slug}
                name={connector.name}
                size="lg"
                fallbackIcon={Icon}
                className="mt-0.5"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                    {CONNECTOR_CATEGORY_LABELS[connector.category]}
                  </span>
                  {isMockMode && (
                    <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning">
                      <FlaskConical aria-hidden className="size-3" />
                      Modo Protótipo (Mocks Locais)
                    </span>
                  )}
                </div>
                <Dialog.Title className="mt-1 font-brand text-[20px] font-bold leading-snug tracking-h2 text-vt-graphite">
                  {oauthStep
                    ? `Etapa 2/2 · Autorizar OAuth (${connector.name})`
                    : isEditing
                      ? `Editar conta · ${connector.name}`
                      : `Conectar conta · ${connector.name}`}
                </Dialog.Title>
                <Dialog.Description
                  id="connect-account-description"
                  className="mt-0.5 text-xs text-vt-muted-text"
                >
                  Autenticação: {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}.
                  {connector.auth_type === "oauth2" && !isEditing
                    ? " Fluxo OAuth em 2 etapas: registro pendente seguido de consentimento."
                    : " Campos gerados dinamicamente pelos metadados do conector."}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de conexão">
                <X className="size-5" />
              </VtButton>
            </Dialog.Close>
          </div>

          {oauthStep ? (
            /* ── Etapa 2: Autorização OAuth 2.0 ── */
            <div
              data-testid="oauth-step-2-panel"
              className="flex flex-1 flex-col justify-between overflow-y-auto bg-vt-surface"
            >
              <div className="space-y-4 px-6 py-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-inner-card border border-vt-info/30 bg-vt-info-bg/50 px-4 py-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-vt-graphite">
                      Etapa 1 concluída: {oauthStep.connection.account_label}
                    </p>
                    <p className="text-[11px] text-vt-muted-text">
                      A conexão foi registrada com status inicial{" "}
                      <code className="font-mono font-semibold">pending_authorization</code>.
                    </p>
                  </div>
                  <StatusBadge kind="connection_status" value={oauthStep.initiation.status} />
                </div>

                <div className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 text-xs">
                  <p className="font-semibold text-vt-graphite">
                    Detalhes da sessão de autorização OAuth 2.0
                  </p>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                      URL de autorização gerada
                    </span>
                    <p
                      data-testid="oauth-authorization-url"
                      className="mt-1 break-all rounded-[10px] border border-vt-border bg-vt-surface px-3 py-2 font-mono text-[11px] text-vt-graphite"
                    >
                      {oauthStep.initiation.authorization_url}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-vt-muted-text">
                    <span>
                      State:{" "}
                      <code className="font-mono text-vt-graphite">
                        {oauthStep.initiation.state}
                      </code>
                    </span>
                    <span>
                      Escopos:{" "}
                      <code className="font-mono text-vt-graphite">
                        {oauthStep.connection.scopes.join(", ")}
                      </code>
                    </span>
                  </div>
                </div>

                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-inner-card border border-dashed border-vt-warning/70 bg-vt-warning-bg/70 px-4 py-3 text-xs text-vt-warning"
                >
                  <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <p>{oauthStep.initiation.notice}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
                <VtButton
                  variant="ghost"
                  data-testid="oauth-keep-pending-btn"
                  onClick={() => {
                    const createdConn = oauthStep.connection;
                    setOauthStep(null);
                    onOpenChange(false);
                    onSaved?.(createdConn);
                  }}
                >
                  Deixar pendente por enquanto
                </VtButton>
                <VtButton
                  variant="primary"
                  data-testid="oauth-complete-callback-btn"
                  onClick={handleContinueOAuth}
                >
                  <ExternalLink aria-hidden className="size-4" />
                  {isMockMode
                    ? "Simular retorno do provedor"
                    : "Continuar para autorização do provedor"}
                </VtButton>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="flex flex-1 flex-col overflow-hidden"
            >
              {/* Corpo rolável 100% opaco (#FFFFFF) */}
              <div className="flex-1 space-y-5 overflow-y-auto bg-vt-surface px-6 py-5">
                {/* Aviso UI-HONESTY-01 obrigatório */}
                <div
                  role="note"
                  data-testid="connect-modal-honesty-notice"
                  className="flex items-start gap-3 rounded-inner-card border border-dashed border-vt-warning/70 bg-vt-warning-bg/70 px-4 py-3 text-xs leading-relaxed text-vt-warning"
                >
                  <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <p>
                    <span className="font-semibold">Simulação visual de interface:</span> Conexão
                    registrada apenas localmente para demonstração — autenticação OAuth e validação
                    real de credenciais serão executadas pelo servidor.
                  </p>
                </div>

                {/* Alerta de reautorização quando editando conta em needs_reauth/expired/pending */}
                {initialConnection && connectionNeedsReauth(initialConnection.status) && (
                  <div
                    data-testid="modal-reauth-banner"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-warning/50 bg-vt-warning-bg/60 px-4 py-3 text-xs text-vt-warning"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <div>
                        <p className="font-semibold">Esta conexão precisa ser reautorizada</p>
                        <p className="text-vt-graphite">
                          Renove o consentimento ou credencial para restaurar o status Ativa.
                        </p>
                      </div>
                    </div>
                    <VtButton
                      size="sm"
                      variant="secondary"
                      data-testid="modal-reauthorize-now-btn"
                      disabled={reauthorizeMutation.isPending}
                      onClick={() => reauthorizeMutation.mutate(initialConnection.id)}
                    >
                      <RefreshCw aria-hidden className="size-3.5" />
                      Reautorizar
                    </VtButton>
                  </div>
                )}

                {/* Seletor rápido para atalho "+ Conector personalizado" */}
                {!isEditing &&
                  switchableConnectors &&
                  switchableConnectors.length > 1 &&
                  onSelectConnectorSlug && (
                    <div>
                      <label
                        htmlFor="custom-connector-selector"
                        className="block text-xs font-semibold text-vt-graphite"
                      >
                        Tipo de conector personalizado
                      </label>
                      <select
                        id="custom-connector-selector"
                        value={connector.slug}
                        onChange={(ev) => onSelectConnectorSlug(ev.target.value)}
                        className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                      >
                        {switchableConnectors.map((item) => (
                          <option key={item.slug} value={item.slug}>
                            {item.name} — {CONNECTOR_AUTH_TYPE_LABELS[item.auth_type]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {/* Identificação multi-conta e ambiente */}
                <div className="grid grid-cols-1 gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="conn-account-label"
                      className="block text-xs font-semibold text-vt-graphite"
                    >
                      Rótulo da conta <span className="text-vt-danger">*</span>
                    </label>
                    <input
                      id="conn-account-label"
                      type="text"
                      value={accountLabel}
                      onChange={(ev) => {
                        setAccountLabel(ev.target.value);
                        if (fieldErrors["account_label"]) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next["account_label"];
                            return next;
                          });
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors["account_label"])}
                      placeholder={`Ex.: ${connector.name} · Financeiro`}
                      className={cn(
                        "mt-1.5 h-10 w-full rounded-control border bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text",
                        fieldErrors["account_label"]
                          ? "border-vt-danger"
                          : "border-vt-border-control",
                      )}
                    />
                    {fieldErrors["account_label"] && (
                      <p role="alert" className="mt-1 text-xs font-medium text-vt-danger">
                        {fieldErrors["account_label"]}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-vt-graphite">
                      Ambiente da conexão
                    </p>
                    <SegmentedControl
                      ariaLabel="Ambiente da conexão"
                      value={environment}
                      onChange={setEnvironment}
                      options={ENVIRONMENT_OPTIONS}
                      className="w-full"
                    />
                  </div>
                </div>

                {/* Fluxo visual OAuth simulado com seleção de escopos */}
                {connector.auth_type === "oauth2" && connector.scopes.length > 0 && (
                  <div className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <KeyRound aria-hidden className="size-4 text-vt-graphite" />
                        <span className="text-xs font-semibold text-vt-graphite">
                          Etapa 1/2 · Escopos OAuth 2.0
                        </span>
                      </div>
                      <span className="vt-num rounded-pill border border-vt-border-subtle bg-vt-surface px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
                        {selectedScopes.length}/{connector.scopes.length} selecionados
                      </span>
                    </div>
                    <p className="text-xs text-vt-muted-text">
                      Selecione as permissões previstas. Ao salvar, a conexão é criada como{" "}
                      <strong>Aguardando autorização</strong> e avança para a etapa de
                      consentimento.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {connector.scopes.map((scope) => {
                        const checked = selectedScopes.includes(scope);
                        return (
                          <button
                            key={scope}
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            onClick={() => toggleScope(scope)}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-control border px-2.5 py-1.5 font-mono text-xs transition-colors",
                              checked
                                ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                                : "border-vt-border bg-vt-surface text-vt-muted-text hover:text-vt-graphite",
                            )}
                          >
                            <span
                              className={cn(
                                "flex size-4 items-center justify-center rounded-[4px] border",
                                checked
                                  ? "border-vt-orange-deep bg-vt-orange-deep text-vt-on-accent"
                                  : "border-vt-border-control bg-vt-surface",
                              )}
                            >
                              {checked && <Check aria-hidden className="size-3" />}
                            </span>
                            {scope}
                          </button>
                        );
                      })}
                    </div>
                    {fieldErrors["scopes"] && (
                      <p role="alert" className="text-xs font-medium text-vt-danger">
                        {fieldErrors["scopes"]}
                      </p>
                    )}
                  </div>
                )}

                {/* Campos dinâmicos dirigidos por connector.config_fields */}
                {connector.config_fields.length > 0 && (
                  <div className="space-y-3.5">
                    <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                      Parâmetros de configuração ({connector.name})
                    </p>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      {connector.config_fields.map((field) => {
                        const inputId = `conn-field-${field.key}`;
                        const err = fieldErrors[field.key];
                        const isSecret = field.type === "secret";
                        const revealed = Boolean(revealedSecrets[field.key]);
                        const value = configValues[field.key] ?? "";
                        const existingSecretPreview = isEditing
                          ? initialConnection?.config_summary[field.key]
                          : undefined;
                        const spanFull =
                          field.type === "url" ||
                          field.type === "multiline" ||
                          field.type === "json" ||
                          field.type === "certificate";

                        return (
                          <div key={field.key} className={cn(spanFull && "sm:col-span-2")}>
                            <label
                              htmlFor={inputId}
                              className="block text-xs font-semibold text-vt-graphite"
                            >
                              {field.label}
                              {field.required && !existingSecretPreview && (
                                <span className="ml-0.5 text-vt-danger">*</span>
                              )}
                            </label>

                            {field.type === "select" ? (
                              <select
                                id={inputId}
                                value={value}
                                aria-invalid={Boolean(err)}
                                onChange={(ev) => handleFieldChange(field.key, ev.target.value)}
                                className={cn(
                                  "mt-1.5 h-10 w-full rounded-control border bg-vt-surface px-3 text-sm text-vt-graphite",
                                  err ? "border-vt-danger" : "border-vt-border-control",
                                )}
                              >
                                {(field.options ?? []).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : field.type === "secret_ref" ? (
                              <select
                                id={inputId}
                                value={value}
                                aria-invalid={Boolean(err)}
                                onChange={(ev) => handleFieldChange(field.key, ev.target.value)}
                                className={cn(
                                  "mt-1.5 h-10 w-full rounded-control border bg-vt-surface px-3 font-mono text-xs text-vt-graphite",
                                  err ? "border-vt-danger" : "border-vt-border-control",
                                )}
                              >
                                <option value="">Nenhum segredo vinculado</option>
                                {variables.map((v) => (
                                  <option key={v.id} value={v.key}>
                                    {v.key} ({v.is_secret ? "Segredo" : "Variável"} ·{" "}
                                    {v.environment})
                                  </option>
                                ))}
                              </select>
                            ) : field.type === "boolean" ? (
                              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-vt-graphite">
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={value === "true"}
                                  onChange={(ev) =>
                                    handleFieldChange(
                                      field.key,
                                      ev.target.checked ? "true" : "false",
                                    )
                                  }
                                  className="size-4 rounded border-vt-border-control accent-vt-orange-deep"
                                />
                                <span>{field.placeholder ?? "Habilitado"}</span>
                              </label>
                            ) : field.type === "multiline" || field.type === "json" ? (
                              <textarea
                                id={inputId}
                                rows={3}
                                value={value}
                                aria-invalid={Boolean(err)}
                                onChange={(ev) => handleFieldChange(field.key, ev.target.value)}
                                placeholder={field.placeholder}
                                className={cn(
                                  "mt-1.5 w-full rounded-control border bg-vt-surface px-3 py-2 text-xs text-vt-graphite placeholder:text-vt-muted-text",
                                  field.type === "json" && "font-mono",
                                  err ? "border-vt-danger" : "border-vt-border-control",
                                )}
                              />
                            ) : (
                              <div className="relative mt-1.5">
                                <input
                                  id={inputId}
                                  type={
                                    isSecret && !revealed
                                      ? "password"
                                      : field.type === "url"
                                        ? "url"
                                        : field.type === "number"
                                          ? "number"
                                          : "text"
                                  }
                                  value={value}
                                  aria-invalid={Boolean(err)}
                                  onChange={(ev) => handleFieldChange(field.key, ev.target.value)}
                                  placeholder={
                                    existingSecretPreview
                                      ? `Atual: ${existingSecretPreview} (deixe vazio para manter)`
                                      : field.placeholder
                                  }
                                  className={cn(
                                    "h-10 w-full rounded-control border bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text",
                                    (isSecret || field.type === "certificate") && "font-mono",
                                    isSecret && "pr-10",
                                    field.type === "number" && "vt-num",
                                    err ? "border-vt-danger" : "border-vt-border-control",
                                  )}
                                />
                                {isSecret && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedSecrets((prev) => ({
                                        ...prev,
                                        [field.key]: !prev[field.key],
                                      }))
                                    }
                                    aria-label={
                                      revealed ? `Ocultar ${field.label}` : `Mostrar ${field.label}`
                                    }
                                    className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
                                  >
                                    {revealed ? (
                                      <EyeOff aria-hidden className="size-4" />
                                    ) : (
                                      <Eye aria-hidden className="size-4" />
                                    )}
                                  </button>
                                )}
                              </div>
                            )}

                            {field.helper_text && !err && (
                              <p className="mt-1 text-[11px] text-vt-muted-text">
                                {field.helper_text}
                              </p>
                            )}
                            {err && (
                              <p role="alert" className="mt-1 text-xs font-medium text-vt-danger">
                                {err}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {hasCertificateField && (
                      <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5">
                        <label
                          htmlFor="conn-credential-expires-at"
                          className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite"
                        >
                          <FileKey2 aria-hidden className="size-3.5 text-vt-muted-text" />
                          Validade do Certificado A1 / credencial (opcional)
                        </label>
                        <input
                          id="conn-credential-expires-at"
                          type="date"
                          value={credentialExpiresAt}
                          onChange={(ev) => setCredentialExpiresAt(ev.target.value)}
                          className="vt-num mt-1.5 h-10 w-full max-w-[240px] rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
                        />
                        <p className="mt-1 text-[11px] text-vt-muted-text">
                          Alertas automáticos serão exibidos quando o vencimento estiver em até 30
                          dias.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Resultado estruturado do "Testar conexão" antes de salvar */}
                {testResult && (
                  <div
                    role="status"
                    data-testid="connect-modal-test-result"
                    className={cn(
                      "space-y-2 rounded-inner-card border p-3.5 text-xs",
                      testResult.ok
                        ? "border-vt-success/40 bg-vt-success-bg/50 text-vt-graphite"
                        : "border-vt-danger/40 bg-vt-danger-bg/60 text-vt-danger",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 font-semibold",
                          testResult.ok ? "text-vt-success" : "text-vt-danger",
                        )}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 aria-hidden className="size-4" />
                        ) : (
                          <AlertTriangle aria-hidden className="size-4" />
                        )}
                        {testResult.ok ? "Teste aprovado" : "Falha na verificação"}
                      </span>
                      <div className="vt-num flex flex-wrap items-center gap-2 font-mono text-[11px] text-vt-muted-text">
                        <span>HTTP {testResult.http_status}</span>
                        <span>·</span>
                        <span>{testResult.latency_ms} ms</span>
                        {testResult.certificate_expires_in_days !== null && (
                          <>
                            <span>·</span>
                            <span
                              className={cn(
                                testResult.certificate_expires_in_days <= 30 &&
                                  "font-semibold text-vt-warning",
                              )}
                            >
                              Certificado: {testResult.certificate_expires_in_days}d
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="leading-relaxed text-vt-graphite">{testResult.summary}</p>
                    {testResult.missing_scopes.length > 0 && (
                      <p className="text-[11px] text-vt-warning">
                        Escopos ausentes:{" "}
                        <code className="font-mono">{testResult.missing_scopes.join(", ")}</code>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Rodapé 100% opaco com Testar antes de salvar + único CTA primário #B84A1A */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
                <VtButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="connect-account-test-before-save"
                  disabled={
                    testBeforeSaveMutation.isPending ||
                    saveMutation.isPending ||
                    connector.availability === "planned"
                  }
                  onClick={() => testBeforeSaveMutation.mutate()}
                >
                  <FlaskConical aria-hidden className="size-3.5" />
                  {testBeforeSaveMutation.isPending ? "Testando…" : "Testar conexão"}
                </VtButton>

                <div className="flex items-center gap-2">
                  <VtButton
                    variant="ghost"
                    onClick={() => onOpenChange(false)}
                    disabled={saveMutation.isPending}
                  >
                    Cancelar
                  </VtButton>
                  <VtButton
                    type="submit"
                    variant="primary"
                    data-testid="connect-account-submit"
                    disabled={saveMutation.isPending || connector.availability === "planned"}
                  >
                    <Link2 aria-hidden className="size-4" />
                    {isEditing
                      ? "Salvar alterações"
                      : connector.auth_type === "oauth2"
                        ? "Criar e iniciar OAuth"
                        : "Conectar conta"}
                  </VtButton>
                </div>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
