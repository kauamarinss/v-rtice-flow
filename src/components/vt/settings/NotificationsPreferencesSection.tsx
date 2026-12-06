import { useEffect, useState } from "react";
import { Bell, Eye, Globe, Save } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/components/vt/preferences";
import { OpaqueSurface, VtButton, VtSelect } from "@/components/vt/surfaces";
import { cn } from "@/lib/utils";

const NOTIF_PREFS_STORAGE_KEY = "vertice_notification_preferences";

interface NotificationPrefsState {
  slaEmail: boolean;
  reconciliationImmediate: boolean;
  dailyDigest: boolean;
  timezone: string;
}

const DEFAULT_NOTIF_PREFS: NotificationPrefsState = {
  slaEmail: true,
  reconciliationImmediate: true,
  dailyDigest: true,
  timezone: "America/Sao_Paulo",
};

const TIMEZONE_OPTIONS = [
  { value: "America/Sao_Paulo", label: "Brasília / São Paulo (GMT-3)" },
  { value: "America/Fortaleza", label: "Nordeste / Fortaleza (GMT-3)" },
  { value: "America/Manaus", label: "Amazônia / Manaus (GMT-4)" },
  { value: "America/Rio_Branco", label: "Acre / Rio Branco (GMT-5)" },
  { value: "UTC", label: "Tempo Universal Coordenado (UTC)" },
] as const;

function readNotificationPrefs(): NotificationPrefsState {
  try {
    if (typeof window === "undefined") return DEFAULT_NOTIF_PREFS;
    const raw = window.localStorage.getItem(NOTIF_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIF_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefsState>;
    return {
      slaEmail: parsed.slaEmail ?? DEFAULT_NOTIF_PREFS.slaEmail,
      reconciliationImmediate:
        parsed.reconciliationImmediate ?? DEFAULT_NOTIF_PREFS.reconciliationImmediate,
      dailyDigest: parsed.dailyDigest ?? DEFAULT_NOTIF_PREFS.dailyDigest,
      timezone: parsed.timezone ?? DEFAULT_NOTIF_PREFS.timezone,
    };
  } catch {
    return DEFAULT_NOTIF_PREFS;
  }
}

function writeNotificationPrefs(next: NotificationPrefsState): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(NOTIF_PREFS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    /* ignore storage errors */
  }
}

export function NotificationsPreferencesSection() {
  const { reduceTransparency, setReduceTransparency } = usePreferences();
  const [prefs, setPrefs] = useState<NotificationPrefsState>(DEFAULT_NOTIF_PREFS);

  useEffect(() => {
    setPrefs(readNotificationPrefs());
  }, []);

  const updatePref = <K extends keyof NotificationPrefsState>(
    key: K,
    value: NotificationPrefsState[K],
  ) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      writeNotificationPrefs(next);
      return next;
    });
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
                Notifica instantaneamente quando uma escrita externa em produção exige verificação
                auditada antes de qualquer reenvio.
              </p>
            </div>
            <Switch
              id="notif-reconciliation"
              data-testid="notif-reconciliation-switch"
              checked={prefs.reconciliationImmediate}
              onCheckedChange={(v) => updatePref("reconciliationImmediate", v)}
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
                Envia aviso antecipado quando um lote de aprovação estiver próximo do vencimento de
                SLA ou for encaminhado à sua alçada.
              </p>
            </div>
            <Switch
              id="notif-sla-email"
              data-testid="notif-sla-email-switch"
              checked={prefs.slaEmail}
              onCheckedChange={(v) => updatePref("slaEmail", v)}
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
                Consolidado matinal com execuções concluídas, pendências humanas e consumo das cotas
                da organização.
              </p>
            </div>
            <Switch
              id="notif-daily-digest"
              data-testid="notif-daily-digest-switch"
              checked={prefs.dailyDigest}
              onCheckedChange={(v) => updatePref("dailyDigest", v)}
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
              value={prefs.timezone}
              onChange={(e) => updatePref("timezone", e.target.value)}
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
              data-testid="save-notifications-prefs-btn"
              onClick={() => {
                writeNotificationPrefs(prefs);
                toast.success("Preferências de notificação e fuso horário salvas.");
              }}
            >
              <Save aria-hidden className="size-4" />
              Salvar preferências
            </VtButton>
          </div>
        </div>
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
