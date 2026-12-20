import type {
  DepartmentColorHint,
  FreezeWindowScope,
  MfaPolicy,
  OrganizationMemberStatus,
  PermissionKey,
  PlatformRole,
  SsoProvider,
} from "@/types/verticeApi";

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  group: "Operação & Governança" | "Construção & IA" | "Administração";
}

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = [
  "inbox.view",
  "approvals.decide",
  "quarantine.resolve",
  "reconciliation.execute",
  "workflows.view",
  "workflows.edit",
  "workflows.publish",
  "runs.view",
  "runs.execute",
  "integrations.manage",
  "ai_providers.manage",
  "agents.manage",
  "team.manage",
  "audit.view",
  "billing.view",
  "settings.manage",
];

export const PERMISSION_CATALOG: readonly PermissionMeta[] = [
  {
    key: "inbox.view",
    label: "Visualizar Central de operações",
    description: "Acompanhar fila humana unificada, KPIs e alertas de SLA.",
    group: "Operação & Governança",
  },
  {
    key: "approvals.decide",
    label: "Decidir aprovações em lote",
    description: "Aprovar ou rejeitar lotes respeitando o teto individual de alçada financeira.",
    group: "Operação & Governança",
  },
  {
    key: "quarantine.resolve",
    label: "Resolver itens em quarentena",
    description:
      "Inspecionar linhas retidas, exportar CSV e liberar ou descartar com justificativa.",
    group: "Operação & Governança",
  },
  {
    key: "reconciliation.execute",
    label: "Executar reconciliação externa",
    description: "Consultar estado remoto, vincular comprovante ou autorizar 1 única tentativa.",
    group: "Operação & Governança",
  },
  {
    key: "runs.view",
    label: "Visualizar execuções e auditoria",
    description: "Consultar histórico, linha do tempo por etapa e payloads demonstrativos.",
    group: "Operação & Governança",
  },
  {
    key: "runs.execute",
    label: "Executar automações em sombra e produção",
    description: "Disparar execuções manuais de automações em modo sombra ou produção.",
    group: "Operação & Governança",
  },
  {
    key: "workflows.view",
    label: "Visualizar automações",
    description: "Navegar pela biblioteca e abrir fluxos em modo leitura.",
    group: "Construção & IA",
  },
  {
    key: "workflows.edit",
    label: "Criar e editar rascunhos",
    description: "Modificar grafos, salvar revisões otimistas e simular execuções.",
    group: "Construção & IA",
  },
  {
    key: "workflows.publish",
    label: "Publicar em produção",
    description: "Promover automações de Modo sombra ou Rascunho para Produção.",
    group: "Construção & IA",
  },
  {
    key: "integrations.manage",
    label: "Gerenciar integrações e conexões",
    description: "Conectar, testar e desconectar contas de ERP, WMS, CRM e APIs.",
    group: "Construção & IA",
  },
  {
    key: "ai_providers.manage",
    label: "Gerenciar provedores de IA (BYOK)",
    description: "Cadastrar chaves de modelos, modelos padrão e políticas de fallback.",
    group: "Construção & IA",
  },
  {
    key: "agents.manage",
    label: "Gerenciar agentes de IA",
    description: "Criar, versionar e testar agentes especialistas e coordenadores.",
    group: "Construção & IA",
  },
  {
    key: "team.manage",
    label: "Gerenciar equipe, departamentos e RBAC",
    description: "Convidar colaboradores, estruturar departamentos e configurar papéis/SoD.",
    group: "Administração",
  },
  {
    key: "audit.view",
    label: "Consultar trilha de auditoria",
    description:
      "Inspecionar histórico auditável de alterações de governança, segurança, automações e execuções.",
    group: "Administração",
  },
  {
    key: "billing.view",
    label: "Visualizar consumo e orçamento",
    description: "Consultar limites mensais, custos estimados de IA e faturamento.",
    group: "Administração",
  },
  {
    key: "settings.manage",
    label: "Gerenciar configurações e segurança",
    description: "Editar políticas de MFA/SSO, SoD e Janelas de Congelamento.",
    group: "Administração",
  },
];

export const PERMISSION_GROUPS: readonly PermissionMeta["group"][] = [
  "Operação & Governança",
  "Construção & IA",
  "Administração",
];

export const DEFAULT_ROLE_PERMISSIONS: Record<PlatformRole, readonly PermissionKey[]> = {
  super_admin: [...ALL_PERMISSION_KEYS],
  org_admin: [...ALL_PERMISSION_KEYS],
  manager: [
    "inbox.view",
    "approvals.decide",
    "quarantine.resolve",
    "reconciliation.execute",
    "workflows.view",
    "workflows.edit",
    "workflows.publish",
    "runs.view",
    "runs.execute",
    "integrations.manage",
    "agents.manage",
    "audit.view",
    "billing.view",
  ],
  operator: [
    "inbox.view",
    "approvals.decide",
    "quarantine.resolve",
    "workflows.view",
    "runs.view",
    "runs.execute",
  ],
};

/**
 * Teto padrão RBAC organizacional em centavos inteiros exatos (zero float).
 * Operador = R$ 10.000,00 (1_000_000 cents) para demonstrar governança real de alçada
 * contra lotes maiores na fila operacional (ex.: R$ 48.230,75).
 */
export const DEFAULT_RBAC_CEILING_CENTS: Record<PlatformRole, number | null> = {
  super_admin: null,
  org_admin: null,
  manager: 25_000_000,
  operator: 1_000_000,
};

export const DEPARTMENT_COLOR_OPTIONS: ReadonlyArray<{
  value: DepartmentColorHint;
  label: string;
  pillClass: string;
  dotClass: string;
}> = [
  {
    value: "terracotta",
    label: "Terracota Vértice",
    pillClass: "bg-vt-orange-mist text-vt-orange-deep",
    dotClass: "bg-vt-orange-deep",
  },
  {
    value: "neutral",
    label: "Neutro corporativo",
    pillClass: "bg-vt-surface-hover text-vt-graphite",
    dotClass: "bg-vt-stone",
  },
  {
    value: "green",
    label: "Verde operacional",
    pillClass: "bg-vt-success-bg text-vt-success",
    dotClass: "bg-vt-success",
  },
  {
    value: "amber",
    label: "Âmbar atenção",
    pillClass: "bg-vt-warning-bg text-vt-warning",
    dotClass: "bg-vt-warning",
  },
  {
    value: "ai",
    label: "Roxo inteligência",
    pillClass: "bg-vt-ai-bg text-vt-ai",
    dotClass: "bg-vt-ai",
  },
];

export function getDepartmentColorSpec(hint: DepartmentColorHint) {
  return DEPARTMENT_COLOR_OPTIONS.find((opt) => opt.value === hint) ?? DEPARTMENT_COLOR_OPTIONS[1]!;
}

export const MEMBER_STATUS_LABELS: Record<OrganizationMemberStatus, string> = {
  active: "Ativo",
  invited: "Convidado",
  disabled: "Desativado",
};

export const FREEZE_SCOPE_LABELS: Record<FreezeWindowScope, string> = {
  all_production: "Toda a produção",
  financial_only: "Apenas fluxos financeiros/fiscais",
  selected_departments: "Departamentos selecionados",
};

export const MFA_POLICY_LABELS: Record<MfaPolicy, { label: string; description: string }> = {
  optional: {
    label: "Opcional",
    description: "Cada colaborador escolhe ativar o segundo fator nas preferências de acesso.",
  },
  admins_only: {
    label: "Apenas administradores",
    description:
      "Exigido para Admin da Empresa e Fundador & CEO · Vértice antes de alterar governança.",
  },
  required_all: {
    label: "Obrigatório para todos",
    description: "Todos os colaboradores ativos devem manter autenticação multifator configurada.",
  },
};

export const SSO_PROVIDER_LABELS: Record<SsoProvider, string> = {
  none: "Desativado (e-mail corporativo)",
  okta: "Okta Workforce Identity (SAML 2.0 / OIDC)",
  microsoft_entra: "Microsoft Entra ID (Azure AD)",
  google_workspace_saml: "Google Workspace SAML",
};

export function slugifyDepartment(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || "departamento";
}

export function isFreezeWindowCurrentlyActive(
  startsAt: string,
  endsAt: string,
  active: boolean,
  nowMs = Date.now(),
): boolean {
  if (!active) return false;
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return nowMs >= start && nowMs <= end;
}
