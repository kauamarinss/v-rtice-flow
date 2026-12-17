import { createFileRoute, Link } from "@tanstack/react-router";
import { Group, Panel, useDefaultLayout } from "react-resizable-panels";
import { ArrowLeft, Lock, Workflow } from "lucide-react";
import { AccessDeniedView } from "@/components/vt/AccessDeniedView";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { ConfirmDeleteModal } from "@/components/vt/ConfirmDeleteModal";
import { EmptyState } from "@/components/vt/EmptyState";
import { MobileDesktopHintBanner } from "@/components/vt/MobileDesktopHintBanner";
import { VtCardsSkeleton } from "@/components/vt/Skeletons";
import { DrawerResizeHandle, OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { useResizableDrawer } from "@/hooks/useResizableDrawer";
import {
  SAFE_LAYOUT_STORAGE,
  VtResizableSplit,
  VtResizeSeparator,
} from "@/components/vt/VtResizableSplit";
import { UnsavedChangesDialog } from "@/components/vt/UnsavedChangesDialog";
import { cn } from "@/lib/utils";
import { VerticeApiError } from "@/types/verticeApi";
import { HybridGraphCanvas } from "@/components/vt/editor/HybridGraphCanvas";
import { AccessibleFlowList } from "@/components/vt/editor/AccessibleFlowList";
import { DevModePalettePanel } from "@/components/vt/editor/DevModePalettePanel";
import { NodeCatalogDrawer } from "@/components/vt/editor/NodeCatalogDrawer";
import { StageTransitionModal } from "@/components/vt/editor/StageTransitionModal";
import { WorkflowVersionHistoryModal } from "@/components/vt/editor/WorkflowVersionHistoryModal";
import { FlowEditorHeader } from "@/components/vt/editor/FlowEditorHeader";
import { FlowEditorRightPanel } from "@/components/vt/editor/FlowEditorRightPanel";
import { RevisionConflictBanner } from "@/components/vt/editor/RevisionConflictBanner";
import { useWorkflowEditor } from "@/components/vt/editor/useWorkflowEditor";

export const Route = createFileRoute("/flows/$id")({
  head: () => ({
    meta: [
      { title: "Editor de Fluxo Híbrido — Vértice" },
      {
        name: "description",
        content:
          "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP, Modo Desenvolvedor e governança.",
      },
      { property: "og:title", content: "Editor de Fluxo Híbrido — Vértice" },
      {
        property: "og:description",
        content:
          "Editor visual de automações híbridas com catálogo de nós, mapeamento visual de dados, POP, Modo Desenvolvedor e governança.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FlowEditorRoute,
});

function FlowEditorRoute() {
  const { id } = Route.useParams();
  return <FlowEditorPage workflowId={id} />;
}

export function FlowEditorPage({ workflowId }: { workflowId: string }) {
  const editor = useWorkflowEditor(workflowId);

  const inspectorDrawerResizable = useResizableDrawer({
    defaultWidth: 420,
    minWidth: 420,
    maxWidth: 1280,
    viewportPadding: 24,
  });

  const devThreePaneLayout = useDefaultLayout({
    id: "vertice_layout_flow_dev_3pane_v1",
    panelIds: ["dev-palette", "dev-canvas", "dev-side"],
    storage: SAFE_LAYOUT_STORAGE,
    onlySaveAfterUserInteractions: true,
  });

  if (!editor.canViewWorkflows) {
    return (
      <AccessDeniedView areaLabel="Editor de automação" requiredPermissions={["workflows.view"]} />
    );
  }

  if (
    (editor.isLoading && !editor.savedSnapshot) ||
    (!editor.savedSnapshot && editor.fetchedWorkflow && !editor.isError)
  ) {
    return <VtCardsSkeleton count={2} columnsClassName="grid-cols-1" />;
  }

  if (editor.isError && !editor.savedSnapshot) {
    const notFoundError =
      editor.error instanceof VerticeApiError && editor.error.code === "NOT_FOUND"
        ? editor.error
        : null;
    if (!notFoundError) {
      return (
        <div className="py-6">
          <ApiErrorState
            error={editor.error}
            title="Não foi possível carregar o fluxo"
            onRetry={() => {
              void editor.refetchWorkflow();
            }}
            isRetrying={editor.isFetchingWorkflow}
            testId="flow-detail-error-state"
            secondaryAction={
              <VtButton asChild variant="secondary">
                <Link to="/flows">
                  <ArrowLeft aria-hidden className="size-4" />
                  Voltar para Automações
                </Link>
              </VtButton>
            }
          />
        </div>
      );
    }

    return (
      <OpaqueSurface data-testid="flow-not-found-state">
        <EmptyState
          icon={Workflow}
          title="Fluxo não encontrado"
          description={
            notFoundError.message || "Este fluxo não existe ou não pertence à organização ativa."
          }
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/flows">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Automações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  if (!editor.savedSnapshot) {
    return (
      <OpaqueSurface data-testid="flow-not-found-state">
        <EmptyState
          icon={Workflow}
          title="Fluxo não encontrado"
          description="Este fluxo não existe ou não pertence à organização ativa."
          action={
            <VtButton asChild variant="secondary" size="sm">
              <Link to="/flows">
                <ArrowLeft aria-hidden className="size-4" />
                Voltar para Automações
              </Link>
            </VtButton>
          }
        />
      </OpaqueSurface>
    );
  }

  const { savedSnapshot } = editor;
  const effectiveViewMode = editor.isBelowCanvasMin ? "list" : editor.viewMode;
  const assistantOpen =
    editor.rightTab === "assistant" && (!editor.isBelowEditorSplit || editor.sideDrawerOpen);

  const canvasOrListPane =
    effectiveViewMode === "canvas" ? (
      <HybridGraphCanvas
        graph={editor.draftGraph}
        selectedNodeId={editor.selectedNodeId}
        onSelectNode={editor.handleSelectNode}
        onMoveNode={editor.handleMoveNode}
        onMoveNodeStart={editor.handleMoveNodeStart}
        onAddNode={editor.handleAddNode}
        onOpenCatalog={() => editor.setCatalogOpen(true)}
        viewMode={editor.viewMode}
        onViewModeChange={editor.setViewMode}
        onToggleAssistant={editor.handleToggleAssistant}
        assistantOpen={assistantOpen}
        canUndo={editor.canUndo}
        canRedo={editor.canRedo}
        onUndo={editor.handleUndo}
        onRedo={editor.handleRedo}
        connections={editor.connections}
        connectors={editor.connectors}
        agents={editor.agents}
        aiProviders={editor.aiProviders}
        simulatedNodeIds={editor.simulatedNodeIds}
        validationIssues={editor.validationReport?.issues ?? []}
        fitRequestKey={editor.fitRequestKey}
      />
    ) : (
      <AccessibleFlowList
        graph={editor.draftGraph}
        selectedNodeId={editor.selectedNodeId}
        onSelectNode={(id) => editor.handleSelectNode(id)}
        onOpenCatalog={() => editor.setCatalogOpen(true)}
        onSwitchToCanvas={() => editor.setViewMode("canvas")}
        onToggleAssistant={editor.handleToggleAssistant}
        assistantOpen={assistantOpen}
        connections={editor.connections}
        validationIssues={editor.validationReport?.issues ?? []}
        canSwitchToCanvas={!editor.isBelowCanvasMin}
        {...(editor.isBelowCanvasMin
          ? {
              viewportNotice:
                "Edição visual de grafo requer tela a partir de 1024 px. Modo Lista acessível ativado automaticamente para inspeção e edição completa.",
            }
          : {})}
      />
    );

  const renderRightPanel = (inDrawer: boolean) => (
    <FlowEditorRightPanel
      inDrawer={inDrawer}
      rightTab={editor.rightTab}
      onRightTabChange={editor.setRightTab}
      onCloseDrawer={() => editor.setSideDrawerOpen(false)}
      outputBadgeCount={editor.outputBadgeCount}
      workflow={savedSnapshot}
      selectedNode={editor.selectedNode}
      draftGraph={editor.draftGraph}
      draftCounts={editor.draftCounts}
      connections={editor.connections}
      connectors={editor.connectors}
      agents={editor.agents}
      aiProviders={editor.aiProviders}
      variables={editor.variables}
      validationReport={editor.validationReport}
      onDismissValidation={() => editor.setValidationReport(null)}
      simulatedRun={editor.simulatedRun}
      onDismissSimulation={() => editor.setSimulatedRun(null)}
      onSelectNode={editor.handleSelectNode}
      onUpdateNode={editor.handleUpdateNode}
      onRemoveNode={editor.handleRemoveNode}
      onAddEdge={editor.handleAddEdge}
      onRemoveEdge={editor.handleRemoveEdge}
      onApplyAssistantProposal={editor.handleApplyAssistantProposal}
    />
  );

  return (
    <div
      data-testid="flow-editor-root"
      data-dev-mode={editor.isDevMode ? "true" : "false"}
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden",
        editor.isDevMode ? "h-dvh w-full gap-2 bg-vt-canvas p-2.5" : "h-full gap-3",
      )}
    >
      <MobileDesktopHintBanner
        className="mb-0 shrink-0"
        message="O Editor Visual de Fluxos recomenda tela ≥ 1024 px. No celular, o modo Lista acessível segue utilizável."
      />

      <FlowEditorHeader
        workflow={savedSnapshot}
        draftName={editor.draftName}
        onDraftNameChange={editor.setDraftName}
        baseRevision={editor.baseRevision}
        hasUnsavedChanges={editor.hasUnsavedChanges}
        hasNodes={editor.draftGraph.nodes.length > 0}
        orgDepartments={editor.orgDepartments}
        isDevMode={editor.isDevMode}
        devPaletteOpen={editor.devPaletteOpen}
        isBelowEditorSplit={editor.isBelowEditorSplit}
        canEditWorkflows={editor.canEditWorkflows}
        canSimulateWorkflow={editor.canSimulateWorkflow}
        canChangeStage={editor.canChangeStage}
        roleName={editor.roleName}
        isValidating={editor.validateMutation.isPending}
        isSimulating={editor.simulateMutation.isPending}
        isSaving={editor.saveDraftMutation.isPending}
        moreActionsOpen={editor.moreActionsOpen}
        onMoreActionsOpenChange={editor.setMoreActionsOpen}
        onOpenDevPalette={() => editor.setDevPaletteOpen(true)}
        onToggleDevMode={editor.toggleDevMode}
        onOpenVersionsModal={() => editor.setVersionsModalOpen(true)}
        onValidate={() => editor.validateMutation.mutate()}
        onSimulate={() => editor.simulateMutation.mutate()}
        onSaveDraft={() => editor.saveDraftMutation.mutate()}
        onOpenStageModal={editor.handleOpenStageModal}
        onOpenSideDrawer={() => editor.setSideDrawerOpen(true)}
        onOpenDeleteModal={editor.handleOpenDeleteModal}
      />

      {/* Aviso de modo leitura quando sem workflows.edit */}
      {!editor.canEditWorkflows && (
        <div
          role="note"
          data-testid="flow-editor-readonly-notice"
          className="flex shrink-0 items-center gap-2 rounded-control border border-vt-border bg-vt-surface px-3.5 py-2 text-xs text-vt-muted-text shadow-vt-xs"
        >
          <Lock aria-hidden className="size-3.5 shrink-0 text-vt-warning" />
          <span>
            <strong className="font-semibold text-vt-graphite">
              Modo leitura ({editor.roleName ?? "Sessão não autenticada"}):
            </strong>{" "}
            {editor.canPublishWorkflow ? (
              <>
                você pode inspecionar etapas e promover para Modo sombra/Produção (
                <code className="font-mono text-[11px]">workflows.publish</code>), mas editar
                rascunhos e simular execuções exigem{" "}
                <code className="font-mono text-[11px]">workflows.edit</code>.
              </>
            ) : (
              <>
                você pode inspecionar etapas e validar estrutura, mas editar/simular exige{" "}
                <code className="font-mono text-[11px]">workflows.edit</code> e promover para Modo
                sombra/Produção exige{" "}
                <code className="font-mono text-[11px]">workflows.publish</code>.
              </>
            )}
          </span>
        </div>
      )}

      {editor.conflictMessage && (
        <RevisionConflictBanner
          message={editor.conflictMessage}
          isReloading={editor.isReloadingLatest}
          onReloadLatest={() => void editor.handleReloadLatest()}
        />
      )}

      {/* Área Principal em Altura Total (100dvh) — Split Redimensionável (>=1280px) ou Drawer Lateral (<1280px) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!editor.isBelowEditorSplit ? (
          editor.isDevMode && editor.devPaletteOpen ? (
            <Group
              id="vertice_layout_flow_dev_3pane_v1"
              orientation="horizontal"
              defaultLayout={devThreePaneLayout.defaultLayout}
              onLayoutChanged={devThreePaneLayout.onLayoutChanged}
              data-testid="resizable-split-dev-3pane"
              className="flex h-full min-h-0 w-full"
            >
              <Panel
                id="dev-palette"
                defaultSize="18%"
                minSize="14%"
                maxSize="30%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                <DevModePalettePanel
                  graph={editor.draftGraph}
                  selectedNodeId={editor.selectedNodeId}
                  simulatedNodeIds={editor.simulatedNodeIds}
                  validationIssues={editor.validationReport?.issues ?? []}
                  onSelectNode={(id) => editor.handleSelectNode(id)}
                  onAddQuickNode={editor.handleAddNode}
                  onSelectCatalogTemplate={editor.handleSelectCatalogTemplate}
                  onOpenCatalog={() => editor.setCatalogOpen(true)}
                  onCollapse={() => {
                    editor.setDevPaletteOpen(false);
                    editor.requestFit();
                  }}
                />
              </Panel>
              <VtResizeSeparator
                id="dev-sep-left"
                ariaLabel="Redimensionar paleta rápida"
                className="my-1"
              />
              <Panel
                id="dev-canvas"
                defaultSize="54%"
                minSize="35%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                {canvasOrListPane}
              </Panel>
              <VtResizeSeparator
                id="dev-sep-right"
                ariaLabel="Redimensionar painel lateral"
                className="my-1"
              />
              <Panel
                id="dev-side"
                defaultSize="28%"
                minSize="22%"
                maxSize="45%"
                style={{ overflow: "hidden", height: "100%" }}
                className="flex h-full min-h-0 flex-col"
              >
                {renderRightPanel(false)}
              </Panel>
            </Group>
          ) : (
            <VtResizableSplit
              storageId={
                editor.isDevMode
                  ? "vertice_layout_flow_dev_2pane_v1"
                  : "vertice_layout_flow_editor_v1"
              }
              fullHeight
              leftId="editor-canvas"
              rightId="editor-side"
              defaultLeftSize={editor.isDevMode ? "70%" : "68%"}
              defaultRightSize={editor.isDevMode ? "30%" : "32%"}
              minLeftSize="45%"
              minRightSize="24%"
              maxRightSize="50%"
              left={canvasOrListPane}
              right={renderRightPanel(false)}
            />
          )
        ) : (
          /* Entre 1024px–1279px (Canvas) e <1024px (Lista acessível): Workspace em 100% + Inspetor em Drawer sobreposto */
          <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
            {canvasOrListPane}

            {editor.sideDrawerOpen && (
              <>
                <div
                  aria-hidden="true"
                  data-testid="inspector-drawer-scrim"
                  onClick={() => editor.setSideDrawerOpen(false)}
                  className="vt-scrim fixed inset-0 z-40"
                />
                <aside
                  role="complementary"
                  aria-label="Inspetor e Assistente do fluxo"
                  data-testid="editor-inspector-drawer"
                  style={inspectorDrawerResizable.drawerStyle}
                  className={cn(
                    "fixed right-0 z-50 flex flex-col overflow-hidden",
                    inspectorDrawerResizable.canResize ? "bottom-3 top-3" : "inset-y-0 w-full",
                  )}
                >
                  {inspectorDrawerResizable.canResize && (
                    <DrawerResizeHandle
                      handleProps={inspectorDrawerResizable.handleProps}
                      isResizing={inspectorDrawerResizable.isResizing}
                    />
                  )}
                  {renderRightPanel(true)}
                </aside>
              </>
            )}
          </div>
        )}
      </div>

      {/* Paleta Categorizada de Nós (100% Opaca #FFFFFF) */}
      <NodeCatalogDrawer
        open={editor.catalogOpen}
        onOpenChange={editor.setCatalogOpen}
        connections={editor.connections}
        connectors={editor.connectors}
        agents={editor.agents}
        aiProviders={editor.aiProviders}
        onSelectTemplate={editor.handleSelectCatalogTemplate}
      />

      {/* Modal 100% Opaco de Histórico de Versões & POP Operacional (Flow-to-SOP) */}
      <WorkflowVersionHistoryModal
        open={editor.versionsModalOpen}
        onOpenChange={editor.setVersionsModalOpen}
        workflow={savedSnapshot}
        draftName={editor.draftName}
        draftDescription={editor.draftDescription}
        draftGraph={editor.draftGraph}
        baseRevision={editor.baseRevision}
        hasUnsavedChanges={editor.hasUnsavedChanges}
        isRestoring={editor.restoreVersionMutation.isPending}
        connections={editor.connections}
        connectors={editor.connectors}
        agents={editor.agents}
        onRestoreVersion={(rev) => editor.restoreVersionMutation.mutate(rev)}
      />

      {/* Modal 100% Opaco de Alteração de Estágio / Publicação */}
      <StageTransitionModal
        open={editor.stageModalOpen}
        onOpenChange={editor.handleStageModalOpenChange}
        workflow={{ ...savedSnapshot, revision: editor.baseRevision }}
        draftGraph={editor.draftGraph}
        connections={editor.connections}
        hasUnsavedChanges={editor.hasUnsavedChanges}
        isSubmitting={editor.transitionStageMutation.isPending}
        errorMessage={editor.stageError}
        onSaveBeforeTransition={() => editor.saveDraftMutation.mutate()}
        onRemapConnections={editor.handleRemapConnections}
        onConfirmTransition={(targetStatus, note) =>
          editor.transitionStageMutation.mutate({ targetStatus, note })
        }
      />

      {/* Modal 100% opaco de exclusão / arquivamento governado */}
      <ConfirmDeleteModal
        open={editor.deleteModalOpen}
        onClose={editor.handleCloseDeleteModal}
        onConfirm={() => editor.deleteWorkflowMutation.mutate()}
        isPending={editor.deleteWorkflowMutation.isPending}
        mode={savedSnapshot.has_run_history ? "archive" : "delete"}
        title={savedSnapshot.has_run_history ? "Arquivar e remover automação" : "Excluir automação"}
        description={
          savedSnapshot.status === "published" || savedSnapshot.status === "shadow"
            ? "Mova a automação para rascunho (draft_only) ou arquive antes de excluir."
            : savedSnapshot.has_run_history
              ? "Esta automação possui histórico de execuções registrado. Ao confirmar, ela será arquivada (soft delete) e ocultada das listas ativas, preservando o histórico em /runs."
              : "Esta automação não possui execuções registradas e será excluída definitivamente da organização."
        }
        entityName={savedSnapshot.name}
        entityCode={savedSnapshot.code}
        blockingDependencies={editor.deleteBlockingDependencies}
        errorMessage={editor.deleteError}
        confirmLabel={savedSnapshot.has_run_history ? "Arquivar automação" : "Excluir automação"}
      />

      {/* Diálogo 100% opaco contra perda acidental de alterações não salvas */}
      <UnsavedChangesDialog
        open={editor.navigationBlocker.status === "blocked"}
        entityLabel={`a automação ${savedSnapshot.code}`}
        onStay={() => editor.navigationBlocker.reset?.()}
        onDiscard={() => editor.navigationBlocker.proceed?.()}
      />
    </div>
  );
}
