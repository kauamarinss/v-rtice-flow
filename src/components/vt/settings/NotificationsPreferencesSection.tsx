import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Bell, Eye, Globe, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { ApiErrorState } from "@/components/vt/ApiErrorState";
import { usePreferences } from "@/components/vt/preferences";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { extractFieldErrors, isServerOrNetworkError } from "@/lib/apiErrorHandler";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys, STALE_TIMES } from "@/services/queryKeys";
import type { NotificationPreferences } from "@/types/verticeApi";

const DEFAULT_NOTIF_PREFS: NotificationPreferences = {
  sla_email: true,
  reconciliation_immediate: true,
  daily_digest: true,
};

const TIMEZONE_OPTIONS = [
  { value: "America/Sao_Paulo", label: "Brasília / São Paulo (GMT-3)" },
  { value: "America/Fortaleza", label: "Nordeste / Fortaleza (GMT-3)" },
  { value: "America/Manaus", label: "Amazônia / Manaus (GMT-4)" },
  { value: "America/Rio_Branco", label: "Acre / Rio Branco (GMT-5)" },
  { value: "UTC", label: "Tempo Universal Coordenado (UTC)" },
] as const;

export function NotificationsPreferencesSection() {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const canQuery = session ? session.authenticated : true;
  const { reduceTransparency, setReduceTransparency } = usePreferences();

  const prefsQuery = useQuery({
    queryKey: queryKeys.settings.notifications(),
    queryFn: () => getApiClient().getNotificationPreferences(),
    enabled: canQuery,
    staleTime: STALE_TIMES.DEFAULT,
  });

  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIF_PREFS);
  const [timezone, setTimezone] = useState<string>("America/Sao_Paulo");

  useEffect(() => {
    if (prefsQuery.data) {
      setPrefs(prefsQuery.data);
    }
  }, [prefsQuery.data]);

  const updatePrefsMutation = useMutation({
    mutationFn: (next: NotificationPreferences) =>
      getApiClient().updateNotificationPreferences(next),
    onSuccess: (saved) => {
      qc.setQueryData(queryKeys.settings.notifications(), saved);
      setPrefs(saved);
    },
    onError: (err) => {
      if (isServerOrNetworkError(err)) return;
      const extracted = extractFieldErrors(err);
      toast.error(extracted.formMessage ?? "Não foi possível salvar as preferências de alerta.");
    },
  });

  const togglePref = (key: keyof NotificationPreferences, value: boolean) => {
    const next: NotificationPreferences = { ...prefs, [key]: value };
    setPrefs(next);
    updatePrefsMutation.mutate(next);
  };

  return (
    <div data-testid="settings-section-preferences" className="space-y-5">
      {/* Canais de alerta e notificações */}
      <OpaqueSurface data-testid="settings-section-notifications" className="space-y-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
            <Bell aria-hidden className="size-4" />
          </span>
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Notificações e alertas operacionais
            </h2>
            <p className="mt-0.5 text-sm text-vt-muted-text">
              Escolha quais eventos críticos devem gerar alertas imediatos ou compor seu resumo
              diário.
            </p>
          </div>
        </div>

        {prefsQuery.isError ? (
          <ApiErrorState
            compact
            error={prefsQuery.error}
            onRetry={() => void prefsQuery.refetch()}
            isRetrying={prefsQuery.isFetching}
          />
        ) : prefsQuery.isLoading ? (
          <div
            data-testid="notifications-prefs-loading"
            className="flex items-center gap-2 py-6 text-sm text-vt-muted-text"
          >
            <Loader2
              aria-hidden
              className="size-4 animate-spin text-vt-orange-deep motion-reduce:animate-none"
            />
            Carregando preferências de notificação…
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="notif-reconciliation"
                    className="cursor-pointer text-sm font-semibold text-vt-graphite"
                  >
                    Alertas imediatos de reconciliação
                  </label>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    Notifica instantaneamente quando uma escrita externa em produção exige
                    verificação auditada antes de qualquer reenvio.
                  </p>
                </div>
                <Switch
                  id="notif-reconciliation"
                  data-testid="notif-reconciliation-switch"
                  checked={prefs.reconciliation_immediate}
                  disabled={updatePrefsMutation.isPending}
                  onCheckedChange={(v) => togglePref("reconciliation_immediate", v)}
                  aria-label="Alertas imediatos de reconciliação"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="notif-sla-email"
                    className="cursor-pointer text-sm font-semibold text-vt-graphite"
                  >
                    Alertas de SLA próximo por e-mail
                  </label>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    Envia aviso antecipado quando um lote de aprovação estiver próximo do vencimento
                    de SLA ou for encaminhado à sua alçada.
                  </p>
                </div>
                <Switch
                  id="notif-sla-email"
                  data-testid="notif-sla-email-switch"
                  checked={prefs.sla_email}
                  disabled={updatePrefsMutation.isPending}
                  onCheckedChange={(v) => togglePref("sla_email", v)}
                  aria-label="Alertas de SLA próximo por e-mail"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="notif-daily-digest"
                    className="cursor-pointer text-sm font-semibold text-vt-graphite"
                  >
                    Resumo operacional diário
                  </label>
                  <p className="mt-0.5 text-xs leading-relaxed text-vt-muted-text">
                    Consolidado matinal com execuções concluídas, pendências humanas e consumo das
                    cotas da organização.
                  </p>
                </div>
                <Switch
                  id="notif-daily-digest"
                  data-testid="notif-daily-digest-switch"
                  checked={prefs.daily_digest}
                  disabled={updatePrefsMutation.isPending}
                  onCheckedChange={(v) => togglePref("daily_digest", v)}
                  aria-label="Resumo operacional diário"
                />
              </div>
            </div>

            {/* Fuso horário */}
            <div className="grid grid-cols-1 items-end gap-4 border-t border-vt-border-subtle pt-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="prefs-timezone-select"
                  className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite"
                >
                  <Globe aria-hidden className="size-3.5 text-vt-muted-text" />
                  Fuso horário da interface
                </label>
                <VtSelect
                  id="prefs-timezone-select"
                  data-testid="prefs-timezone-select"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </VtSelect>
              </div>

              <div className="flex justify-end">
                <VtButton
                  variant="secondary"
                  disabled={updatePrefsMutation.isPending}
                  data-testid="save-notifications-prefs-btn"
                  onClick={() => {
                    updatePrefsMutation.mutate(prefs, {
                      onSuccess: () => {
                        toast.success("Preferências de notificação e fuso horário salvas.");
                      },
                    });
                  }}
                >
                  <Save aria-hidden className="size-4" />
                  {updatePrefsMutation.isPending ? "Salvando…" : "Salvar preferências"}
                </VtButton>
              </div>
            </div>
          </>
        )}
      </OpaqueSurface>

      {/* Acessibilidade visual — Reduzir transparência */}
      <OpaqueSurface data-testid="settings-section-appearance" className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
            <Eye aria-hidden className="size-4" />
          </span>
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Acessibilidade visual
            </h2>
            <p className="mt-0.5 text-sm text-vt-muted-text">
              Ajuste o contraste das barras e menus flutuantes para maior conforto visual em
              jornadas longas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="settings-reduce-transparency"
                className="cursor-pointer font-brand text-[15px] font-semibold text-vt-graphite"
              >
                Reduzir transparência
              </label>
              <span
                data-testid="settings-transparency-status"
                className={cn(
                  "rounded-pill px-2.5 py-0.5 text-xs font-semibold",
                  reduceTransparency
                    ? "bg-vt-orange-mist text-vt-orange-deep"
                    : "border border-vt-border-subtle bg-vt-surface text-vt-muted-text",
                )}
              >
                {reduceTransparency
                  ? "Ativado · Superfícies sólidas"
                  : "Desativado · Translucidez suave"}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-vt-muted-text">
              Substitui o efeito translúcido da barra lateral, cabeçalho, menus e busca rápida por
              superfícies sólidas de alto contraste.
            </p>
          </div>
          <Switch
            id="settings-reduce-transparency"
            data-testid="settings-reduce-transparency-switch"
            checked={reduceTransparency}
            onCheckedChange={setReduceTransparency}
            aria-label="Reduzir transparência"
          />
        </div>
      </OpaqueSurface>
    </div>
  );
}
