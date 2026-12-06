import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Bot,
  Check,
  Network,
  Plug,
  Plus,
  ShieldAlert,
  Trash2,
  Wrench,
} from "lucide-react";
import { EmptyState } from "@/components/vt/EmptyState";
import { ProviderLogo } from "@/components/vt/ProviderLogo";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { VtButton } from "@/components/vt/surfaces";
import {
  AGENT_TOOL_PERMISSION_LABELS,
  AGENT_TOOL_PERMISSION_ORDER,
} from "@/lib/ai";
import { getConnectorIcon } from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import type {
  AgentEntity,
  AgentRoleKind,
  AgentToolBinding,
  AgentToolPermissionMode,
  ConnectorConnection,
  ConnectorDefinition,
} from "@/types/verticeApi";

export interface AgentToolsBindingProps {
  connections: ConnectorConnection[];
  connectors: ConnectorDefinition[];
  toolBindings: AgentToolBinding[];
  onChangeToolBindings: (next: AgentToolBinding[]) => void;
  roleKind: AgentRoleKind;
  availableSubAgents: AgentEntity[];
  delegatedAgentIds: string[];
  onChangeDelegatedAgentIds: (next: string[]) => void;
}

export function AgentToolsBinding({
  connections,
  connectors,
  toolBindings,
  onChangeToolBindings,
  roleKind,
  availableSubAgents,
  delegatedAgentIds,
  onChangeDelegatedAgentIds,
}: AgentToolsBindingProps) {
  const connectorBySlug = useMemo(
    () => new Map(connectors.map((c) => [c.slug, c])),
    [connectors],
  );
  const connectionById = useMemo(
    () => new Map(connections.map((c) => [c.id, c])),
    [connections],
  );

  const activeConnections = useMemo(
    () => connections.filter((c) => c.status !== "disabled"),
    [connections],
  );

  const [selectedConnId, setSelectedConnId] = useState<string>(activeConnections[0]?.id ?? "");
  const [selectedCapKey, setSelectedCapKey] = useState<string>("");
  const [selectedPermission, setSelectedPermission] =
    useState<AgentToolPermissionMode>("read_only");

  useEffect(() => {
    if (activeConnections.length === 0) {
      setSelectedConnId("");
      return;
    }
    if (!activeConnections.some((c) => c.id === selectedConnId)) {
      setSelectedConnId(activeConnections[0]?.id ?? "");
    }
  }, [activeConnections, selectedConnId]);

  const selectedConnection = useMemo(
    () => activeConnections.find((c) => c.id === selectedConnId) ?? null,
    [activeConnections, selectedConnId],
  );

  const selectedConnectorDef = useMemo(
    () =>
      selectedConnection ? connectorBySlug.get(selectedConnection.connector_slug) ?? null : null,
    [selectedConnection, connectorBySlug],
  );

  const { data: connectionCapabilities } = useQuery({
    queryKey: ["connection-capabilities", selectedConnId],
    queryFn: () => getApiClient().listConnectionCapabilities(selectedConnId),
    enabled: Boolean(selectedConnId),
  });

  const availableCapabilities = useMemo(
    () =>
      connectionCapabilities && connectionCapabilities.length > 0
        ? connectionCapabilities
        : (selectedConnectorDef?.capabilities ?? []),
    [connectionCapabilities, selectedConnectorDef],
  );

  useEffect(() => {
    if (availableCapabilities.length === 0) {
      setSelectedCapKey("");
      return;
    }
    if (!availableCapabilities.some((cap) => cap.key === selectedCapKey)) {
      setSelectedCapKey(availableCapabilities[0]?.key ?? "");
    }
  }, [availableCapabilities, selectedCapKey]);

  const alreadyBound = useMemo(
    () =>
      toolBindings.some(
        (b) => b.connection_id === selectedConnId && b.capability_key === selectedCapKey,
      ),
    [toolBindings, selectedConnId, selectedCapKey],
  );

  const handleAddTool = () => {
    if (!selectedConnection || !selectedCapKey || alreadyBound) return;
    const nextBinding: AgentToolBinding = {
      connection_id: selectedConnection.id,
      connector_slug: selectedConnection.connector_slug,
      capability_key: selectedCapKey,
      permission_mode: selectedPermission,
    };
    onChangeToolBindings([...toolBindings, nextBinding]);
  };

  const handleUpdatePermission = (
    connId: string,
    capKey: string,
    permission: AgentToolPermissionMode,
  ) => {
    onChangeToolBindings(
      toolBindings.map((b) =>
        b.connection_id === connId && b.capability_key === capKey
          ? { ...b, permission_mode: permission }
          : b,
      ),
    );
  };

  const handleRemoveTool = (connId: string, capKey: string) => {
    onChangeToolBindings(
      toolBindings.filter(
        (b) => !(b.connection_id === connId && b.capability_key === capKey),
      ),
    );
  };

  const handleToggleSubAgent = (subAgentId: string) => {
    const exists = delegatedAgentIds.includes(subAgentId);
    if (exists) {
      onChangeDelegatedAgentIds(delegatedAgentIds.filter((id) => id !== subAgentId));
    } else {
      onChangeDelegatedAgentIds([...delegatedAgentIds, subAgentId]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Bloco 1: Ferramentas & Integrações da organização */}
      <section aria-label="Ferramentas conectadas" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-brand text-base font-bold tracking-h3 text-vt-graphite">
              Ferramentas &amp; Integrações autorizadas
            </h2>
            <p className="mt-0.5 text-xs text-vt-muted-text">
              Vincule capacidades das conexões reais cadastradas para a organização ativa e defina o nível de permissão de cada ferramenta.
            </p>
          </div>
          <Link
            to="/integrations"
            className="inline-flex items-center gap-1 text-xs font-semibold text-vt-orange-deep hover:underline"
          >
            Gerenciar em Integrações
            <ArrowUpRight aria-hidden className="size-3.5" />
          </Link>
        </div>

        {activeConnections.length === 0 ? (
          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
            <EmptyState
              icon={Plug}
              title="Nenhuma conexão ativa nesta organização"
              description="Cadastre ou reconecte uma conta na Central de Integrações para disponibilizar ferramentas ao agente."
              action={
                <Link to="/integrations">
                  <VtButton variant="secondary" size="sm">
                    Ir para Integrações
                    <ArrowUpRight aria-hidden className="size-3.5" />
                  </VtButton>
                </Link>
              }
            />
          </div>
        ) : (
          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
            <p className="mb-3 text-xs font-semibold text-vt-graphite">
              Adicionar ferramenta a partir das conexões da organização
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="tool-binding-connection"
                  className="block text-[11px] font-semibold text-vt-muted-text"
                >
                  Conexão ativa
                </label>
                <div className="mt-1 flex items-center gap-2">
                  {selectedConnection && (
                    <ProviderLogo
                      brandKey={selectedConnection.connector_slug}
                      name={selectedConnectorDef?.name ?? selectedConnection.connector_slug}
                      size="sm"
                    />
                  )}
                  <select
                    id="tool-binding-connection"
                    data-testid="tool-binding-connection-select"
                    value={selectedConnId}
                    onChange={(ev) => setSelectedConnId(ev.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite"
                  >
                    {activeConnections.map((conn) => {
                      const def = connectorBySlug.get(conn.connector_slug);
                      return (
                        <option key={conn.id} value={conn.id}>
                          {conn.account_label} ({def?.name ?? conn.connector_slug})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tool-binding-capability"
                  className="block text-[11px] font-semibold text-vt-muted-text"
                >
                  Capacidade / ação
                </label>
                <select
                  id="tool-binding-capability"
                  data-testid="tool-binding-capability-select"
                  value={selectedCapKey}
                  onChange={(ev) => setSelectedCapKey(ev.target.value)}
                  className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite"
                >
                  {availableCapabilities.map((cap) => (
                    <option key={cap.key} value={cap.key}>
                      {cap.label} ({cap.key})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="tool-binding-permission"
                  className="block text-[11px] font-semibold text-vt-muted-text"
                >
                  Permissão de governança
                </label>
                <select
                  id="tool-binding-permission"
                  data-testid="tool-binding-permission-select"
                  value={selectedPermission}
                  onChange={(ev) =>
                    setSelectedPermission(ev.target.value as AgentToolPermissionMode)
                  }
                  className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite"
                >
                  {AGENT_TOOL_PERMISSION_ORDER.map((perm) => (
                    <option key={perm} value={perm}>
                      {AGENT_TOOL_PERMISSION_LABELS[perm]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-vt-muted-text">
                {alreadyBound
                  ? "Esta combinação de conexão e capacidade já está vinculada abaixo."
                  : "Alterações entram em vigor no histórico ao clicar em “Salvar versão”."}
              </p>
              <VtButton
                size="sm"
                variant="secondary"
                data-testid="add-tool-binding-btn"
                disabled={!selectedConnection || !selectedCapKey || alreadyBound}
                onClick={handleAddTool}
              >
                <Plus aria-hidden className="size-3.5" />
                Vincular ferramenta
              </VtButton>
            </div>
          </div>
        )}

        {/* Lista de ferramentas vinculadas */}
        {toolBindings.length === 0 ? (
          <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface p-2">
            <EmptyState
              icon={Wrench}
              title="Nenhuma ferramenta vinculada"
              description="Adicione uma capacidade acima para permitir que este agente consulte dados ou proponha ações governadas."
            />
          </div>
        ) : (
          <ul
            data-testid="bound-tools-list"
            className="space-y-2.5"
            aria-label="Ferramentas vinculadas ao agente"
          >
            {toolBindings.map((binding) => {
              const conn = connectionById.get(binding.connection_id);
              const def = connectorBySlug.get(binding.connector_slug);
              const cap = def?.capabilities.find((c) => c.key === binding.capability_key);
              const Icon = getConnectorIcon(def?.icon_key ?? "plug");

              return (
                <li
                  key={`${binding.connection_id}::${binding.capability_key}`}
                  data-testid={`bound-tool-${binding.capability_key}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface px-4 py-3 shadow-vt-xs"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <ProviderLogo
                      brandKey={binding.connector_slug}
                      name={def?.name ?? binding.connector_slug}
                      size="md"
                      fallbackIcon={Icon}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-vt-graphite">
                          {cap?.label ?? binding.capability_key}
                        </span>
                        <span className="rounded-md border border-vt-border-subtle bg-vt-surface-subtle px-1.5 py-0.5 font-mono text-[11px] text-vt-muted-text">
                          {binding.capability_key}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-vt-muted-text">
                        {def?.name ?? binding.connector_slug} ·{" "}
                        {conn?.account_label ?? binding.connection_id}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Permissão da ferramenta ${cap?.label ?? binding.capability_key}`}
                      value={binding.permission_mode}
                      onChange={(ev) =>
                        handleUpdatePermission(
                          binding.connection_id,
                          binding.capability_key,
                          ev.target.value as AgentToolPermissionMode,
                        )
                      }
                      className={cn(
                        "h-9 rounded-[10px] border px-2.5 text-xs font-medium",
                        binding.permission_mode === "read_only"
                          ? "border-vt-border bg-vt-surface text-vt-graphite"
                          : binding.permission_mode === "propose_with_approval"
                            ? "border-vt-warning/40 bg-vt-warning-bg/70 text-vt-warning"
                            : "border-vt-info/40 bg-vt-info-bg/70 text-vt-info",
                      )}
                    >
                      {AGENT_TOOL_PERMISSION_ORDER.map((perm) => (
                        <option key={perm} value={perm}>
                          {AGENT_TOOL_PERMISSION_LABELS[perm]}
                        </option>
                      ))}
                    </select>

                    <VtButton
                      size="sm"
                      variant="ghost"
                      aria-label={`Remover ferramenta ${cap?.label ?? binding.capability_key}`}
                      onClick={() =>
                        handleRemoveTool(binding.connection_id, binding.capability_key)
                      }
                    >
                      <Trash2 aria-hidden className="size-3.5 text-vt-muted-text" />
                    </VtButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bloco 2: Orquestração de Sub-Agentes (exclusivo para Coordenadores) */}
      {roleKind === "coordinator" && (
        <section
          data-testid="coordinator-subagents-section"
          aria-label="Orquestração de Sub-Agentes"
          className="space-y-3 border-t border-vt-border-subtle pt-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
                  <Network aria-hidden className="size-3.5" />
                  Orquestração Multi-Agente
                </span>
                <span className="vt-num text-xs font-medium text-vt-muted-text">
                  {delegatedAgentIds.length} sub-agente(s) vinculado(s)
                </span>
              </div>
              <h3 className="mt-1.5 font-brand text-base font-bold tracking-h3 text-vt-graphite">
                Orquestração de Sub-Agentes
              </h3>
              <p className="mt-0.5 text-xs text-vt-muted-text">
                Selecione agentes especialistas da mesma organização que este coordenador pode acionar e consolidar.
              </p>
            </div>
          </div>

          {availableSubAgents.length === 0 ? (
            <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
              <EmptyState
                icon={Bot}
                title="Nenhum especialista disponível nesta organização"
                description="Crie ao menos um agente especialista em Agentes de IA para delegar tarefas a partir deste coordenador."
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {availableSubAgents.map((sub) => {
                const selected = delegatedAgentIds.includes(sub.id);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    data-testid={`toggle-subagent-${sub.id}`}
                    onClick={() => handleToggleSubAgent(sub.id)}
                    className={cn(
                      "flex items-start gap-3 rounded-inner-card border p-3.5 text-left transition-colors",
                      selected
                        ? "border-vt-ai bg-vt-ai-bg/55 shadow-vt-xs"
                        : "border-vt-border-subtle bg-vt-surface hover:border-vt-border hover:bg-vt-surface-subtle",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border",
                        selected
                          ? "border-vt-ai bg-vt-ai text-vt-on-accent"
                          : "border-vt-border-control bg-vt-surface text-transparent",
                      )}
                    >
                      <Check aria-hidden className="size-3.5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-vt-ai">
                          {sub.code}
                        </span>
                        <StatusBadge
                          kind="agent_status"
                          value={sub.status}
                          className="px-2 py-0 text-[10px]"
                        />
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-vt-graphite">
                        {sub.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-vt-muted-text">
                        {sub.department_label} · {sub.tool_bindings.length} ferramenta(s)
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-[11px] text-vt-muted-text">
            <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-ai" />
            <span>
              Cada sub-agente preserva suas próprias travas de permissão e teto de custo; o coordenador nunca contorna aprovações humanas configuradas nos especialistas.
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
