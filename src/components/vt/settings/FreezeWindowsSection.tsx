import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { AlertTriangle, CalendarClock, Plus, Snowflake, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { formatDateTime } from "@/lib/format";
import { FREEZE_SCOPE_LABELS, isFreezeWindowCurrentlyActive } from "@/lib/team";
import { cn } from "@/lib/utils";
import { isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { getApiClient, isMockMode } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  FreezeWindowEntity,
  FreezeWindowScope,
  UpsertFreezeWindowRequest,
} from "@/types/verticeApi";

export interface FreezeWindowsSectionProps {
  activeOrgId: string | null;
}

const SCOPE_OPTIONS: readonly FreezeWindowScope[] = [
  "all_production",
  "financial_only",
  "selected_departments",
];

function toDatetimeLocalDefault(offsetDays: number, hour: string): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}T${hour}`;
}

export function FreezeWindowsSection({ activeOrgId }: FreezeWindowsSectionProps) {
  const qc = useQueryClient();

  const { data: freezeWindows = [] } = useQuery({
    queryKey: queryKeys.settings.freezeWindows(activeOrgId),
    queryFn: () => getApiClient().listFreezeWindows(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const { data: departments = [] } = useQuery({
    queryKey: queryKeys.team.departments(activeOrgId),
    queryFn: () => getApiClient().listDepartments(),
    enabled: activeOrgId !== null,
    placeholderData: (prev) => prev,
  });

  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [startsAt, setStartsAt] = useState(() => toDatetimeLocalDefault(5, "00:00"));
  const [endsAt, setEndsAt] = useState(() => toDatetimeLocalDefault(7, "23:59"));
  const [scope, setScope] = useState<FreezeWindowScope>("all_production");
  const [selectedDeptSlugs, setSelectedDeptSlugs] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const upsertMutation = useMutation({
    mutationFn: (req: UpsertFreezeWindowRequest) => getApiClient().upsertFreezeWindow(req),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: queryKeys.settings.all(activeOrgId) });
      toast.success(
        `Janela de Congelamento "${saved.title}" salva${isMockMode ? " (simulação local)" : ""}.`,
      );
      setTitle("");
      setReason("");
      setSelectedDeptSlugs([]);
      setFormError(null);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => getApiClient().deleteFreezeWindow(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.settings.all(activeOrgId) });
      toast.success("Janela de Congelamento removida.");
    },
    onError: (err: Error) => {
      if (isServerOrNetworkError(err)) return;
      toast.error(err.message || "Não foi possível remover a Janela de Congelamento.");
    },
  });

  const handleToggleActive = (fw: FreezeWindowEntity, nextActive: boolean) => {
    upsertMutation.mutate({
      id: fw.id,
      title: fw.title,
      reason: fw.reason,
      starts_at: fw.starts_at,
      ends_at: fw.ends_at,
      scope: fw.scope,
      ...(fw.department_ids ? { department_ids: fw.department_ids } : {}),
      active: nextActive,
    });
  };

  const toggleDeptSlug = (slug: string) => {
    setSelectedDeptSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setFormError("Informe o título da Janela de Congelamento (mínimo 3 caracteres).");
      return;
    }
    const startMs = Date.parse(startsAt);
    const endMs = Date.parse(endsAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      setFormError("Informe datas válidas de início e término.");
      return;
    }
    if (endMs <= startMs) {
      setFormError("A data/hora de término deve ser posterior ao início.");
      return;
    }
    if (scope === "selected_departments" && selectedDeptSlugs.length === 0) {
      setFormError("Selecione ao menos um departamento para congelamento segmentado.");
      return;
    }

    upsertMutation.mutate({
      title: trimmedTitle,
      reason: reason.trim() || "Período crítico de estabilidade operacional.",
      starts_at: new Date(startMs).toISOString(),
      ends_at: new Date(endMs).toISOString(),
      scope,
      ...(scope === "selected_departments" ? { department_ids: selectedDeptSlugs } : {}),
      active: true,
    });
  };

  return (
    <OpaqueSurface data-testid="settings-section-freeze-windows" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-info-bg text-vt-info">
            <Snowflake aria-hidden className="size-4" />
          </span>
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Janelas de Congelamento
            </h2>
            <p className="mt-0.5 text-sm text-vt-muted-text">
              Agende períodos de bloqueio de publicações em produção durante fechamentos contábeis,
              inventários ou datas críticas.
            </p>
          </div>
        </div>
      </div>

      {/* Formulário de cadastro */}
      <form
        onSubmit={handleSubmit}
        data-testid="freeze-window-form"
        className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4"
      >
        <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
          Agendar nova Janela de Congelamento
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="freeze-title" className="block text-xs font-semibold text-vt-graphite">
              Título da janela
            </label>
            <input
              id="freeze-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Fechamento Fiscal Q4"
              className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
            />
          </div>

          <div>
            <label htmlFor="freeze-scope" className="block text-xs font-semibold text-vt-graphite">
              Escopo do bloqueio
            </label>
            <VtSelect
              id="freeze-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as FreezeWindowScope)}
              containerClassName="mt-1.5"
            >
              {SCOPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {FREEZE_SCOPE_LABELS[opt]}
                </option>
              ))}
            </VtSelect>
          </div>

          <div>
            <label
              htmlFor="freeze-starts-at"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Início
            </label>
            <input
              id="freeze-starts-at"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite shadow-vt-xs transition-colors duration-150 hover:border-vt-graphite/60 focus-visible:border-vt-focus"
            />
          </div>

          <div>
            <label
              htmlFor="freeze-ends-at"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Término
            </label>
            <input
              id="freeze-ends-at"
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite shadow-vt-xs transition-colors duration-150 hover:border-vt-graphite/60 focus-visible:border-vt-focus"
            />
          </div>
        </div>

        {scope === "selected_departments" && (
          <div>
            <p className="text-xs font-semibold text-vt-graphite">Departamentos afetados</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {departments.map((dept) => {
                const selected = selectedDeptSlugs.includes(dept.slug);
                return (
                  <button
                    key={dept.id}
                    type="button"
                    onClick={() => toggleDeptSlug(dept.slug)}
                    aria-pressed={selected}
                    className={cn(
                      "rounded-pill border px-2.5 py-1 text-xs font-medium transition-colors",
                      selected
                        ? "border-vt-orange-deep bg-vt-orange-mist font-semibold text-vt-orange-deep"
                        : "border-vt-border bg-vt-surface text-vt-graphite hover:bg-vt-surface-hover",
                    )}
                  >
                    {dept.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label htmlFor="freeze-reason" className="block text-xs font-semibold text-vt-graphite">
            Motivo / justificativa operacional
          </label>
          <input
            id="freeze-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Congela publicações em produção durante balancete e inventário físico."
            className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite placeholder:text-vt-muted-text"
          />
        </div>

        {formError && (
          <p
            role="alert"
            className="flex items-center gap-1.5 text-xs font-semibold text-vt-danger"
          >
            <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
            {formError}
          </p>
        )}

        <div className="flex justify-end">
          <VtButton
            type="submit"
            variant="secondary"
            size="sm"
            disabled={upsertMutation.isPending}
            data-testid="add-freeze-window-btn"
          >
            <Plus aria-hidden className="size-3.5" />
            Adicionar Janela de Congelamento
          </VtButton>
        </div>
      </form>

      {/* Lista de Janelas cadastradas */}
      {freezeWindows.length === 0 ? (
        <p className="text-xs text-vt-muted-text">
          Nenhuma Janela de Congelamento configurada para esta organização.
        </p>
      ) : (
        <div className="space-y-2">
          {freezeWindows.map((fw) => {
            const liveNow = isFreezeWindowCurrentlyActive(fw.starts_at, fw.ends_at, fw.active);
            return (
              <div
                key={fw.id}
                data-testid={`freeze-window-item-${fw.id}`}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 rounded-inner-card border p-3.5",
                  liveNow
                    ? "border-vt-info/40 bg-vt-info-bg/40"
                    : "border-vt-border-subtle bg-vt-surface",
                  !fw.active && "opacity-65",
                )}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-vt-graphite">{fw.title}</span>
                    <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-graphite">
                      {FREEZE_SCOPE_LABELS[fw.scope]}
                    </span>
                    {liveNow ? (
                      <span className="rounded-pill bg-vt-info-bg px-2 py-0.5 text-[11px] font-semibold text-vt-info">
                        Em vigor agora
                      </span>
                    ) : fw.active ? (
                      <span className="rounded-pill bg-vt-success-bg px-2 py-0.5 text-[11px] font-semibold text-vt-success">
                        Programada
                      </span>
                    ) : (
                      <span className="rounded-pill bg-vt-disabled-bg px-2 py-0.5 text-[11px] font-semibold text-vt-muted-text">
                        Pausada
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-vt-muted-text">{fw.reason}</p>
                  <p className="vt-num inline-flex items-center gap-1.5 text-[11px] font-medium text-vt-muted-text">
                    <CalendarClock aria-hidden className="size-3.5" />
                    {formatDateTime(fw.starts_at)} → {formatDateTime(fw.ends_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Switch
                    checked={fw.active}
                    onCheckedChange={(checked) => handleToggleActive(fw, checked)}
                    aria-label={`Ativar janela ${fw.title}`}
                  />
                  <VtButton
                    size="sm"
                    variant="ghost"
                    className="text-vt-danger"
                    disabled={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(fw.id)}
                    aria-label={`Remover janela ${fw.title}`}
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                  </VtButton>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </OpaqueSurface>
  );
}
