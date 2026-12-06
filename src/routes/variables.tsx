import * as Dialog from "@radix-ui/react-dialog";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Braces,
  Check,
  Copy,
  FlaskConical,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { EmptyState } from "@/components/vt/EmptyState";
import { PageHeader } from "@/components/vt/PageHeader";
import { usePermissions } from "@/components/vt/permissions";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { OpaqueSurface, SegmentedControl, VtButton } from "@/components/vt/surfaces";
import { useOptionalSession } from "@/components/vt/session";
import { VariableSecretModal } from "@/components/vt/variables/VariableSecretModal";
import { formatDateTime } from "@/lib/format";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type { EnvironmentVariable, VariableEnvironment } from "@/types/verticeApi";

export const Route = createFileRoute("/variables")({
  head: () => ({
    meta: [
      { title: "Variáveis e segredos — Vértice" },
      {
        name: "description",
        content:
          "Cofre multi-tenant de variáveis compartilhadas e segredos por ambiente para consumo seguro em agentes e automações.",
      },
      { property: "og:title", content: "Variáveis e segredos — Vértice" },
      {
        property: "og:description",
        content:
          "Cofre multi-tenant de variáveis compartilhadas e segredos por ambiente para consumo seguro em agentes e automações.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VariablesPage,
});

function copyTextFallback(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text);
  }
  return Promise.resolve();
}

export function VariablesPage() {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const perms = usePermissions();
  const canAccessVariables = perms.canAny(["settings.manage", "integrations.manage"]);
  const activeOrgId = session?.activeOrgId ?? "org_atlas_varejo";

  const [envFilter, setEnvFilter] = useState<VariableEnvironment>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [secretsOnly, setSecretsOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingVar, setEditingVar] = useState<EnvironmentVariable | null>(null);
  const [deletingVar, setDeletingVar] = useState<EnvironmentVariable | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: variables = [], isLoading } = useQuery({
    queryKey: ["variables", activeOrgId, envFilter],
    queryFn: () => getApiClient().listVariables(envFilter === "all" ? undefined : envFilter),
    placeholderData: (prev) => prev,
  });

  const { data: workflowsPage } = useQuery({
    queryKey: ["workflows", activeOrgId],
    queryFn: () => getApiClient().listWorkflows({ limit: 200 }),
    placeholderData: (prev) => prev,
  });
  const workflows = workflowsPage?.items ?? [];

  const { data: connections = [] } = useQuery({
    queryKey: ["connections", activeOrgId],
    queryFn: () => getApiClient().listConnections(),
    placeholderData: (prev) => prev,
  });

  const connectionById = useMemo(
    () => new Map(connections.map((c) => [c.id, c])),
    [connections],
  );

  const deleteMutation = useMutation({
    mutationFn: (id: string) => getApiClient().deleteVariable(id),
    onSuccess: async () => {
      const deletedKey = deletingVar?.key;
      setDeletingVar(null);
      await qc.invalidateQueries({ queryKey: ["variables"] });
      toast.success(
        deletedKey
          ? `Variável ${deletedKey} excluída do cofre da organização.`
          : "Variável excluída com sucesso.",
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível excluir a variável.");
    },
  });

  const workflowById = useMemo(
    () => new Map(workflows.map((wf) => [wf.id, wf])),
    [workflows],
  );

  const filteredVariables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return variables.filter((item) => {
      if (secretsOnly && !item.is_secret) return false;
      if (!q) return true;
      return (
        item.key.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (!item.is_secret && item.value_preview.toLowerCase().includes(q))
      );
    });
  }, [variables, secretsOnly, searchQuery]);

  const hasActiveFilters = envFilter !== "all" || searchQuery.trim() !== "" || secretsOnly;

  const clearFilters = () => {
    setEnvFilter("all");
    setSearchQuery("");
    setSecretsOnly(false);
  };

  const handleCopyReference = (item: EnvironmentVariable) => {
    const refText = `{{env.${item.key}}}`;
    void copyTextFallback(refText).then(() => {
      setCopiedId(item.id);
      toast.success(`Referência ${refText} copiada.`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1800);
    });
  };

  const secretsCount = variables.filter((v) => v.is_secret).length;

  if (!canAccessVariables) {
    return (
      <AccessDeniedView
        areaLabel="Variáveis e segredos"
        requiredPermissions={["settings.manage", "integrations.manage"]}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Variáveis e segredos"
        description={
          session?.activeOrganization
            ? `Cofre isolado por ambiente para ${session.activeOrganization.name}. Referencie via {{env.CHAVE}} em agentes e automações.`
            : "Cofre de variáveis compartilhadas e segredos por ambiente para consumo seguro em agentes e automações."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {isMockMode && (
              <span
                data-testid="variables-prototype-badge"
                className="inline-flex items-center gap-1.5 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-1 text-xs font-semibold text-vt-warning"
              >
                <FlaskConical aria-hidden className="size-3.5" />
                Modo Protótipo (Mocks Locais)
              </span>
            )}
            <VtButton
              variant="primary"
              data-testid="open-new-variable-btn"
              onClick={() => {
                setEditingVar(null);
                setModalOpen(true);
              }}
            >
              <Plus aria-hidden className="size-4" />
              Nova variável
            </VtButton>
          </div>
        }
      />

      {/* Aviso UI-HONESTY-01 sobre cofre KMS no backend */}
      <OpaqueSurface
        variant="card"
        data-testid="variables-honesty-banner"
        className="border-dashed border-vt-warning/60 bg-vt-surface py-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-vt-graphite">
            <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-warning" />
            <p className="leading-relaxed">
              <strong>Proteção de segredos (UI-HONESTY-01):</strong> itens marcados como{" "}
              <strong>Segredo</strong> são exibidos apenas como{" "}
              <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[11px]">
                ••••••••
              </code>
              . Neste modo protótipo, os registros ficam simulados em{" "}
              <code className="font-mono text-[11px]">localStorage</code>; em produção serão
              criptografados no cofre KMS do backend.
            </p>
          </div>
          <span className="vt-num rounded-pill bg-vt-surface-subtle px-2.5 py-1 text-xs font-semibold text-vt-muted-text">
            {variables.length} {variables.length === 1 ? "registro" : "registros"} · {secretsCount}{" "}
            {secretsCount === 1 ? "segredo" : "segredos"}
          </span>
        </div>
      </OpaqueSurface>

      {/* Barra de filtros */}
      <section aria-label="Filtros do cofre de variáveis" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="max-w-full overflow-x-auto">
            <SegmentedControl
              ariaLabel="Filtrar por ambiente"
              value={envFilter}
              onChange={setEnvFilter}
              options={[
                { value: "all", label: "Todos" },
                { value: "production", label: "Produção" },
                { value: "shadow", label: "Modo sombra" },
                { value: "draft", label: "Rascunho" },
              ]}
            />
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Buscar por chave"
              placeholder="Buscar por KEY_NAME ou descrição…"
              className="h-10 w-full rounded-control border border-vt-border-control bg-vt-surface pl-10 pr-9 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca de variáveis"
                className="absolute right-2.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          <label className="flex h-10 cursor-pointer items-center gap-2.5 rounded-control border border-vt-border-subtle bg-vt-surface px-3.5 text-xs font-semibold text-vt-graphite shadow-vt-xs">
            <Lock aria-hidden className="size-3.5 text-vt-muted-text" />
            <span>Somente segredos</span>
            <Switch
              data-testid="filter-secrets-only-switch"
              checked={secretsOnly}
              onCheckedChange={setSecretsOnly}
              aria-label="Somente segredos"
            />
          </label>

          {hasActiveFilters && (
            <VtButton
              variant="ghost"
              size="sm"
              data-testid="variables-clear-filters-btn"
              onClick={clearFilters}
            >
              <RotateCcw aria-hidden className="size-3.5" />
              Limpar filtros
            </VtButton>
          )}
        </div>
      </section>

      {/* Tabela 100% opaca */}
      {isLoading ? (
        <OpaqueSurface>
          <p className="text-sm text-vt-muted-text">Carregando cofre de variáveis…</p>
        </OpaqueSurface>
      ) : filteredVariables.length === 0 ? (
        <OpaqueSurface>
          <EmptyState
            icon={KeyRound}
            title={
              hasActiveFilters
                ? "Nenhuma variável encontrada"
                : "Nenhuma variável configurada nesta empresa"
            }
            description={
              hasActiveFilters
                ? "Nenhuma variável ou segredo corresponde aos filtros de ambiente, busca ou tipo aplicados."
                : "Crie variáveis compartilhadas ou segredos para reutilizar com {{env.CHAVE}} nos seus agentes e fluxos."
            }
            action={
              hasActiveFilters ? (
                <VtButton variant="secondary" size="sm" onClick={clearFilters}>
                  Limpar filtros
                </VtButton>
              ) : (
                <VtButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditingVar(null);
                    setModalOpen(true);
                  }}
                >
                  <Plus aria-hidden className="size-3.5" />
                  Criar primeira variável
                </VtButton>
              )
            }
          />
        </OpaqueSurface>
      ) : (
        <OpaqueSurface variant="table" data-testid="variables-table">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="bg-vt-surface-subtle text-xs uppercase tracking-caps text-vt-muted-text">
                <tr>
                  <th className="px-6 py-3 font-semibold">Chave & Referência</th>
                  <th className="px-4 py-3 font-semibold">Tipo</th>
                  <th className="px-4 py-3 font-semibold">Ambiente</th>
                  <th className="px-4 py-3 font-semibold">Valor</th>
                  <th className="px-4 py-3 font-semibold">Automações</th>
                  <th className="px-6 py-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vt-border-subtle bg-vt-surface">
                {filteredVariables.map((item) => {
                  const isCopied = copiedId === item.id;
                  const workflowCodes = item.used_in_workflow_ids
                    .map((wfId) => workflowById.get(wfId)?.code ?? wfId)
                    .slice(0, 4);

                  return (
                    <tr
                      key={item.id}
                      data-testid={`variable-row-${item.key}`}
                      className="transition-colors hover:bg-vt-surface-subtle/60"
                    >
                      <td className="px-6 py-4 align-top">
                        <div className="flex items-center gap-2">
                          <code className="font-mono text-[13px] font-semibold text-vt-graphite">
                            {item.key}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyReference(item)}
                            data-testid={`copy-var-ref-${item.key}`}
                            title={`Copiar {{env.${item.key}}}`}
                            aria-label={`Copiar referência {{env.${item.key}}}`}
                            className="inline-flex items-center gap-1 rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-vt-muted-text transition-colors hover:border-vt-border hover:bg-vt-surface-hover hover:text-vt-graphite"
                          >
                            {isCopied ? (
                              <Check aria-hidden className="size-3 text-vt-success" />
                            ) : (
                              <Copy aria-hidden className="size-3" />
                            )}
                            {`{{env.${item.key}}}`}
                          </button>
                        </div>
                        {item.description && (
                          <p className="mt-1 max-w-md text-xs text-vt-muted-text">
                            {item.description}
                          </p>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 align-top">
                        {item.is_secret ? (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2.5 py-0.5 text-xs font-semibold text-vt-warning">
                            <Lock aria-hidden className="size-3" />
                            Segredo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-surface-hover px-2.5 py-0.5 text-xs font-semibold text-vt-graphite">
                            <Braces aria-hidden className="size-3" />
                            Variável
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 align-top">
                        <StatusBadge kind="variable_environment" value={item.environment} />
                      </td>

                      <td className="px-4 py-4 align-top">
                        {item.is_secret ? (
                          <div>
                            <code
                              data-testid={`variable-value-${item.key}`}
                              className="font-mono text-xs font-semibold tracking-widest text-vt-graphite"
                            >
                              ••••••••
                            </code>
                            <p className="mt-0.5 text-[11px] text-vt-muted-text">
                              Valor mascarado (protegido)
                            </p>
                          </div>
                        ) : (
                          <div>
                            <code
                              data-testid={`variable-value-${item.key}`}
                              className="break-all font-mono text-xs text-vt-graphite"
                            >
                              {item.value_preview}
                            </code>
                            <p className="vt-num mt-0.5 text-[11px] text-vt-muted-text">
                              Atualizada em {formatDateTime(item.updated_at)}
                            </p>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        {workflowCodes.length === 0 &&
                        (item.used_in_connection_ids?.length ?? 0) === 0 ? (
                          <span className="text-xs text-vt-muted-text">Nenhuma ainda</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {workflowCodes.map((code) => (
                              <span
                                key={code}
                                className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold text-vt-graphite"
                              >
                                {code}
                              </span>
                            ))}
                            {(item.used_in_connection_ids ?? []).map((connId) => (
                              <span
                                key={connId}
                                data-testid={`variable-conn-ref-${item.key}-${connId}`}
                                className="rounded-md border border-vt-orange-deep/30 bg-vt-orange-mist/60 px-1.5 py-0.5 text-[11px] font-semibold text-vt-orange-deep"
                              >
                                Conexão: {connectionById.get(connId)?.account_label ?? connId}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          <VtButton
                            size="sm"
                            variant="ghost"
                            data-testid={`edit-var-btn-${item.key}`}
                            onClick={() => {
                              setEditingVar(item);
                              setModalOpen(true);
                            }}
                          >
                            <Pencil aria-hidden className="size-3.5" />
                            Editar
                          </VtButton>
                          <VtButton
                            size="sm"
                            variant="ghost"
                            data-testid={`delete-var-btn-${item.key}`}
                            onClick={() => setDeletingVar(item)}
                            className="text-vt-danger hover:bg-vt-danger-bg hover:text-vt-danger"
                          >
                            <Trash2 aria-hidden className="size-3.5" />
                            Excluir
                          </VtButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </OpaqueSurface>
      )}

      {/* Modal Criar / Editar */}
      <VariableSecretModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        editing={editingVar}
      />

      {/* Modal 100% opaco de confirmação de exclusão */}
      <Dialog.Root
        open={deletingVar !== null}
        onOpenChange={(next) => {
          if (!next) setDeletingVar(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
          <Dialog.Content
            aria-describedby="delete-var-desc"
            data-testid="delete-variable-modal"
            className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
          >
            <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle px-6 py-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-danger-bg text-vt-danger">
                  <AlertTriangle aria-hidden className="size-4" />
                </span>
                <div>
                  <Dialog.Title className="font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                    Excluir {deletingVar?.is_secret ? "segredo" : "variável"}?
                  </Dialog.Title>
                  <p className="mt-0.5 font-mono text-xs font-semibold text-vt-danger">
                    {deletingVar?.key}
                  </p>
                </div>
              </div>
              <Dialog.Close asChild>
                <VtButton size="icon" variant="ghost" aria-label="Fechar confirmação">
                  <X className="size-4" />
                </VtButton>
              </Dialog.Close>
            </div>

            <div className="space-y-3 px-6 py-5">
              <Dialog.Description
                id="delete-var-desc"
                className="text-sm leading-relaxed text-vt-muted-text"
              >
                Esta ação remove{" "}
                <code className="rounded bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-xs text-vt-graphite">
                  {deletingVar ? `{{env.${deletingVar.key}}}` : ""}
                </code>{" "}
                do cofre da organização ativa. Automações que dependem dessa chave poderão falhar na
                próxima execução.
              </Dialog.Description>
              {deletingVar && (deletingVar.used_in_connection_ids?.length ?? 0) > 0 && (
                <div
                  role="alert"
                  data-testid="delete-variable-secret-ref-warning"
                  className="rounded-inner-card border border-vt-danger/40 bg-vt-danger-bg px-3.5 py-2.5 text-xs text-vt-danger"
                >
                  <strong>Exclusão bloqueada por referência cruzada (`secret_ref`):</strong> esta
                  variável está vinculada a{" "}
                  {deletingVar.used_in_connection_ids!
                    .map((id) => connectionById.get(id)?.account_label ?? id)
                    .join(", ")}
                  . Remova o vínculo em Integrações antes de excluir.
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle px-6 py-4">
              <VtButton
                variant="ghost"
                disabled={deleteMutation.isPending}
                onClick={() => setDeletingVar(null)}
              >
                Cancelar
              </VtButton>
              <VtButton
                variant="destructive"
                disabled={deleteMutation.isPending}
                data-testid="confirm-delete-variable-btn"
                onClick={() => {
                  if (deletingVar) deleteMutation.mutate(deletingVar.id);
                }}
              >
                <Trash2 aria-hidden className="size-4" />
                Confirmar exclusão
              </VtButton>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
