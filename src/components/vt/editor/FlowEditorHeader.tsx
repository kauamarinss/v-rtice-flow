import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Code2,
  History,
  Minimize2,
  MoreHorizontal,
  PanelLeftOpen,
  PanelRightOpen,
  Play,
  Rocket,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { GlassPopover, OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { resolveDepartmentLabel } from "@/lib/format";
import type { DepartmentEntity, WorkflowDetail } from "@/types/verticeApi";

export interface FlowEditorHeaderProps {
  workflow: WorkflowDetail;
  draftName: string;
  onDraftNameChange: (nextName: string) => void;
  baseRevision: number;
  hasUnsavedChanges: boolean;
  hasNodes: boolean;
  orgDepartments: readonly DepartmentEntity[];
  isDevMode: boolean;
  devPaletteOpen: boolean;
  isBelowEditorSplit: boolean;
  canEditWorkflows: boolean;
  canSimulateWorkflow?: boolean;
  canChangeStage: boolean;
  roleName: string | null;
  isValidating: boolean;
  isSimulating: boolean;
  isSaving: boolean;
  moreActionsOpen: boolean;
  onMoreActionsOpenChange: (open: boolean) => void;
  onOpenDevPalette: () => void;
  onToggleDevMode: () => void;
  onOpenVersionsModal: () => void;
  onValidate: () => void;
  onSimulate: () => void;
  onSaveDraft: () => void;
  onOpenStageModal: () => void;
  onOpenSideDrawer: () => void;
  onOpenDeleteModal: () => void;
}

function handleNameKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (e.key === "Enter") {
    e.preventDefault();
    e.currentTarget.blur();
  }
}

export function FlowEditorHeader({
  workflow,
  draftName,
  onDraftNameChange,
  baseRevision,
  hasUnsavedChanges,
  hasNodes,
  orgDepartments,
  isDevMode,
  devPaletteOpen,
  isBelowEditorSplit,
  canEditWorkflows,
  canSimulateWorkflow = canEditWorkflows,
  canChangeStage,
  roleName,
  isValidating,
  isSimulating,
  isSaving,
  moreActionsOpen,
  onMoreActionsOpenChange,
  onOpenDevPalette,
  onToggleDevMode,
  onOpenVersionsModal,
  onValidate,
  onSimulate,
  onSaveDraft,
  onOpenStageModal,
  onOpenSideDrawer,
  onOpenDeleteModal,
}: FlowEditorHeaderProps) {
  const roleLabel = roleName ?? "Sessão não autenticada";

  const handleNameChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!canEditWorkflows) return;
    onDraftNameChange(e.target.value.replace(/\r?\n/g, " "));
  };

  const toggleDevModeButton = (
    <VtButton
      variant="secondary"
      size="sm"
      data-testid="toggle-dev-mode-btn"
      aria-pressed={isDevMode}
      title={
        isDevMode
          ? "Sair do Modo Desenvolvedor (Shift+D)"
          : "Ativar Modo Desenvolvedor de Fluxos (Shift+D)"
      }
      onClick={onToggleDevMode}
    >
      {isDevMode ? (
        <>
          <Minimize2 aria-hidden className="size-3.5" />
          Sair do Modo Desenvolvedor
        </>
      ) : (
        <>
          <Code2 aria-hidden className="size-3.5" />
          Modo Desenvolvedor
        </>
      )}
    </VtButton>
  );

  const coreActionButtons = (
    <>
      <VtButton
        variant="secondary"
        size="sm"
        data-testid="open-versions-modal-btn"
        onClick={onOpenVersionsModal}
      >
        <History aria-hidden className="size-3.5" />
        {isDevMode ? (
          <>
            <span className="hidden xl:inline">Versões & POP</span> (r{baseRevision})
          </>
        ) : (
          <>Versões & POP (r{baseRevision})</>
        )}
      </VtButton>

      <VtButton variant="secondary" size="sm" onClick={onValidate} disabled={isValidating}>
        <ShieldCheck aria-hidden className="size-3.5" />
        Validar fluxo
      </VtButton>

      <VtButton
        variant="secondary"
        size="sm"
        onClick={onSimulate}
        disabled={isSimulating || !hasNodes || !canSimulateWorkflow}
        title={
          canSimulateWorkflow
            ? undefined
            : `O papel ativo (${roleLabel}) não possui permissão workflows.edit para simular execuções.`
        }
      >
        <Play aria-hidden className="size-3.5" />
        Simular execução
      </VtButton>

      <VtButton
        variant="secondary"
        size="sm"
        onClick={onSaveDraft}
        disabled={isSaving || !hasUnsavedChanges || !canEditWorkflows}
        title={
          canEditWorkflows
            ? undefined
            : `O papel ativo (${roleLabel}) não possui permissão workflows.edit para salvar rascunhos.`
        }
      >
        <Save aria-hidden className="size-3.5" />
        Salvar rascunho
      </VtButton>

      <VtButton
        variant="primary"
        size="sm"
        disabled={!canChangeStage}
        title={
          canChangeStage
            ? undefined
            : `O papel ativo (${roleLabel}) não possui permissão workflows.edit ou workflows.publish.`
        }
        onClick={onOpenStageModal}
      >
        <Rocket aria-hidden className="size-3.5" />
        Alterar estágio / Publicar
      </VtButton>

      {isBelowEditorSplit && (
        <VtButton
          variant="secondary"
          size="sm"
          data-testid="open-inspector-drawer-btn"
          onClick={onOpenSideDrawer}
        >
          <PanelRightOpen aria-hidden className="size-3.5" />
          Inspetor
        </VtButton>
      )}
    </>
  );

  const moreActionsMenu = (
    <GlassPopover
      open={moreActionsOpen}
      onOpenChange={onMoreActionsOpenChange}
      align="end"
      ariaLabel="Mais ações da automação"
      className="min-w-[200px]"
      trigger={
        <VtButton
          size="icon"
          variant="ghost"
          data-testid="flow-editor-more-actions-btn"
          aria-label="Mais ações da automação"
          className="size-8 rounded-[10px] text-vt-muted-text hover:text-vt-graphite"
        >
          <MoreHorizontal aria-hidden className="size-4" />
        </VtButton>
      }
    >
      <div role="menu" aria-label="Ações da automação" className="flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          disabled={!canEditWorkflows}
          data-testid="editor-delete-workflow-action"
          title={
            canEditWorkflows
              ? undefined
              : "Requer permissão workflows.edit para excluir automações."
          }
          onClick={onOpenDeleteModal}
          className="flex w-full items-center gap-2 rounded-control px-3 py-2 text-left text-[13px] font-medium text-vt-danger transition-colors duration-150 hover:bg-vt-danger-bg disabled:cursor-not-allowed disabled:text-vt-disabled-text disabled:hover:bg-transparent"
        >
          <Trash2 aria-hidden className="size-3.5 shrink-0" />
          <span>Excluir automação</span>
        </button>
      </div>
    </GlassPopover>
  );

  if (isDevMode) {
    return (
      <OpaqueSurface
        data-testid="dev-mode-top-bar"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[14px] px-3 py-1.5"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Link
            to="/flows"
            className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-vt-border bg-vt-surface-subtle px-2.5 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            <span className="hidden sm:inline">Automações</span>
          </Link>

          {!devPaletteOpen && !isBelowEditorSplit && (
            <button
              type="button"
              onClick={onOpenDevPalette}
              aria-label="Abrir paleta rápida"
              title="Abrir Paleta & Árvore"
              className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-vt-border bg-vt-surface px-2 text-xs font-semibold text-vt-graphite hover:bg-vt-surface-hover"
            >
              <PanelLeftOpen aria-hidden className="size-3.5" />
              Paleta
            </button>
          )}

          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-graphite px-2 py-0.5 font-mono text-[10px] font-semibold text-vt-on-accent">
            <Code2 aria-hidden className="size-3" />
            DEV
          </span>

          <span className="font-mono text-xs font-semibold text-vt-graphite">{workflow.code}</span>

          <textarea
            rows={1}
            aria-label="Nome da automação"
            readOnly={!canEditWorkflows}
            value={draftName}
            onChange={handleNameChange}
            onKeyDown={handleNameKeyDown}
            className="min-w-[160px] flex-1 resize-none overflow-hidden rounded-[8px] border border-transparent bg-transparent px-1.5 py-0.5 font-brand text-sm font-bold leading-snug text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
          />

          <StatusBadge kind="workflow" value={workflow.status} />
          <span
            data-testid="editor-revision-badge"
            className="vt-num rounded-pill border border-vt-border bg-vt-surface-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-vt-muted-text"
          >
            {workflow.active_version ? `${workflow.active_version} · ` : ""}r{baseRevision}
          </span>
          {hasUnsavedChanges && (
            <span
              data-testid="unsaved-changes-badge"
              className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning"
            >
              <span aria-hidden className="size-1.5 rounded-full bg-vt-warning" />
              Não salvo
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {coreActionButtons}
          {toggleDevModeButton}
          {moreActionsMenu}
        </div>
      </OpaqueSurface>
    );
  }

  return (
    <OpaqueSurface data-testid="editor-top-bar" className="shrink-0 p-3.5 sm:px-5 sm:py-3.5">
      <div className="flex flex-col gap-2">
        {/* Linha superior: navegação de retorno, metadados/status e botões de ação */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Link
              to="/flows"
              className="inline-flex h-8 items-center gap-1.5 rounded-control border border-vt-border bg-vt-surface-subtle px-2.5 text-xs font-semibold text-vt-graphite transition-colors hover:bg-vt-surface-hover"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Automações
            </Link>

            <span className="font-mono text-xs font-semibold text-vt-graphite">
              {workflow.code}
            </span>
            <StatusBadge kind="workflow" value={workflow.status} />
            <span
              data-testid="editor-revision-badge"
              className="vt-num rounded-pill border border-vt-border bg-vt-surface-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-vt-muted-text"
            >
              {workflow.active_version ? `${workflow.active_version} · ` : ""}r{baseRevision}
            </span>
            <span className="hidden rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-muted-text md:inline">
              {resolveDepartmentLabel(workflow.department, orgDepartments)}
            </span>
            {hasUnsavedChanges && (
              <span
                data-testid="unsaved-changes-badge"
                className="inline-flex items-center gap-1 rounded-pill bg-vt-warning-bg px-2 py-0.5 text-[11px] font-semibold text-vt-warning"
              >
                <span aria-hidden className="size-1.5 rounded-full bg-vt-warning" />
                Alterações não salvas
              </span>
            )}
          </div>

          {/* Ações do topo — único CTA primário #B84A1A é "Alterar estágio / Publicar" */}
          <div className="flex flex-wrap items-center gap-1.5">
            {toggleDevModeButton}
            {coreActionButtons}
            {moreActionsMenu}
          </div>
        </div>

        {/* Linha dedicada em largura total para o nome completo da automação (sem corte horizontal) */}
        <div className="border-t border-vt-border-subtle pt-1.5">
          <div className="grid">
            <span
              aria-hidden="true"
              className="invisible col-start-1 row-start-1 whitespace-pre-wrap break-words rounded-[10px] border border-transparent px-1.5 py-0.5 font-brand text-[18px] font-bold leading-snug tracking-h2"
            >
              {`${draftName || " "} `}
            </span>
            <textarea
              rows={1}
              aria-label="Nome da automação"
              readOnly={!canEditWorkflows}
              value={draftName}
              onChange={handleNameChange}
              onKeyDown={handleNameKeyDown}
              className="col-start-1 row-start-1 w-full resize-none overflow-hidden rounded-[10px] border border-transparent bg-transparent px-1.5 py-0.5 font-brand text-[18px] font-bold leading-snug tracking-h2 text-vt-graphite transition-colors hover:border-vt-border focus:border-vt-border-control focus:bg-vt-surface"
            />
          </div>
        </div>
      </div>
    </OpaqueSurface>
  );
}
