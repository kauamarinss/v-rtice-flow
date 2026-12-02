import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Check,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Link2,
  ShieldAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { SegmentedControl, VtButton } from "@/components/vt/surfaces";
import {
  CONNECTOR_AUTH_TYPE_LABELS,
  CONNECTOR_CATEGORY_LABELS,
  getConnectorIcon,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type {
  ConnectionEnvironment,
  ConnectorConnection,
  ConnectorDefinition,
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
  const isEditing = Boolean(initialConnection);
  const Icon = getConnectorIcon(connector.icon_key);

  const [accountLabel, setAccountLabel] = useState("");
  const [environment, setEnvironment] = useState<ConnectionEnvironment>("shadow");
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const [revealedSecrets, setRevealedSecrets] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setRevealedSecrets({});

    if (initialConnection) {
      setAccountLabel(initialConnection.account_label);
      setEnvironment(initialConnection.environment);
      setSelectedScopes(
        initialConnection.scopes.length > 0 ? [...initialConnection.scopes] : [...connector.scopes],
      );
      const initialFields: Record<string, string> = {};
      for (const field of connector.config_fields) {
        if (field.type === "secret") {
          // Segredos não são reexibidos em texto claro; usuário preenche apenas se quiser rotacionar.
          initialFields[field.key] = "";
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
      const defaults: Record<string, string> = {};
      for (const field of connector.config_fields) {
        defaults[field.key] = field.type === "select" ? (field.options?.[0] ?? "") : "";
      }
      setConfigValues(defaults);
    }
  }, [open, connector, initialConnection]);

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
        return api.updateConnection(initialConnection.id, {
          account_label: accountLabel.trim(),
          environment,
          scopes: selectedScopes,
          config_values: patchConfig,
        });
      }
      return api.createConnection({
        connector_slug: connector.slug,
        account_label: accountLabel.trim(),
        environment,
        scopes: selectedScopes,
        config_values: configValues,
      });
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ["connections"] });
      void qc.invalidateQueries({ queryKey: ["connection-usage"] });
      toast.success(
        isEditing
          ? `Conta "${saved.account_label}" atualizada localmente.`
          : `Conta "${saved.account_label}" registrada em Modo Protótipo (Mocks Locais).`,
      );
      onOpenChange(false);
      onSaved?.(saved);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível salvar a conexão.");
    },
  });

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
        isEditing && field.type === "secret" && Boolean(initialConnection?.config_summary[field.key]);

      if (field.required && !val && !secretAlreadyConfigured) {
        errors[field.key] = `Campo obrigatório: preencha "${field.label}".`;
        continue;
      }

      if (field.type === "url" && val && !/^https?:\/\/.+/i.test(val)) {
        errors[field.key] = "Informe uma URL válida iniciando com http:// ou https://.";
      }
    }

    if (connector.auth_type === "oauth2" && connector.scopes.length > 0 && selectedScopes.length === 0) {
      errors["scopes"] = "Selecione pelo menos um escopo demonstrativo para continuar.";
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
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-32px)] w-[min(680px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex max-h-[calc(100vh-32px)] flex-col overflow-hidden"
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
                    {isEditing
                      ? `Editar conta · ${connector.name}`
                      : `Conectar conta · ${connector.name}`}
                  </Dialog.Title>
                  <Dialog.Description
                    id="connect-account-description"
                    className="mt-0.5 text-xs text-vt-muted-text"
                  >
                    Autenticação: {CONNECTOR_AUTH_TYPE_LABELS[connector.auth_type]}. Campos gerados
                    dinamicamente pelos metadados do conector.
                  </Dialog.Description>
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar modal de conexão">
                  <X className="size-5" />
                </VtButton>
              </Dialog.Close>
            </div>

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

              {/* Seletor rápido para atalho "+ Conector personalizado" */}
              {!isEditing && switchableConnectors && switchableConnectors.length > 1 && onSelectConnectorSlug && (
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
                        Escopos OAuth 2.0 (consentimento simulado)
                      </span>
                    </div>
                    <span className="vt-num rounded-pill bg-vt-surface px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text border border-vt-border-subtle">
                      {selectedScopes.length}/{connector.scopes.length} selecionados
                    </span>
                  </div>
                  <p className="text-xs text-vt-muted-text">
                    Selecione as permissões previstas para esta conta. Nenhum redirecionamento real
                    para o provedor OAuth ocorre no protótipo.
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

                      return (
                        <div
                          key={field.key}
                          className={cn(field.type === "url" && "sm:col-span-2")}
                        >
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
                          ) : (
                            <div className="relative mt-1.5">
                              <input
                                id={inputId}
                                type={isSecret && !revealed ? "password" : field.type === "url" ? "url" : "text"}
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
                                  isSecret && "pr-10 font-mono",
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

                          {err && (
                            <p role="alert" className="mt-1 text-xs font-medium text-vt-danger">
                              {err}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé 100% opaco com único CTA primário #B84A1A */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <p className="text-xs text-vt-muted-text">
                Escopo isolado na organização ativa · persistência local.
              </p>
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
                  {isEditing ? "Salvar alterações" : "Conectar conta (demo)"}
                </VtButton>
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
