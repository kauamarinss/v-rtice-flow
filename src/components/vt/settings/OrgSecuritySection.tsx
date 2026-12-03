import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  FlaskConical,
  KeyRound,
  Save,
  ShieldCheck,
  ShieldEllipsis,
} from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { MFA_POLICY_LABELS, SSO_PROVIDER_LABELS } from "@/lib/team";
import { cn } from "@/lib/utils";
import { getApiClient, isMockMode } from "@/services/apiClient";
import type {
  MfaPolicy,
  SaveOrgSecuritySettingsRequest,
  SsoProvider,
} from "@/types/verticeApi";

export interface OrgSecuritySectionProps {
  activeOrgId: string;
}

const MFA_OPTIONS: readonly MfaPolicy[] = ["optional", "admins_only", "required_all"];
const SSO_OPTIONS: readonly SsoProvider[] = [
  "none",
  "okta",
  "microsoft_entra",
  "google_workspace_saml",
];

export function OrgSecuritySection({ activeOrgId }: OrgSecuritySectionProps) {
  const qc = useQueryClient();

  const { data: settings } = useQuery({
    queryKey: ["org-security-settings", activeOrgId],
    queryFn: () => getApiClient().getOrgSecuritySettings(),
    placeholderData: (prev) => prev,
  });

  const [mfaPolicy, setMfaPolicy] = useState<MfaPolicy>("admins_only");
  const [ssoEnabled, setSsoEnabled] = useState(false);
  const [ssoProvider, setSsoProvider] = useState<SsoProvider>("microsoft_entra");
  const [ssoDomain, setSsoDomain] = useState("");
  const [sessionTimeout, setSessionTimeout] = useState("480");
  const [sodEnforced, setSodEnforced] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setMfaPolicy(settings.mfa_policy);
    setSsoEnabled(settings.sso_enabled_demo);
    setSsoProvider(settings.sso_provider);
    setSsoDomain(settings.sso_domain);
    setSessionTimeout(String(settings.session_timeout_minutes));
    setSodEnforced(settings.sod_enforced_demo);
    setFormError(null);
  }, [settings]);

  const saveMutation = useMutation({
    mutationFn: (req: SaveOrgSecuritySettingsRequest) =>
      getApiClient().saveOrgSecuritySettings(req),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["org-security-settings"] });
      toast.success(
        `Políticas de segurança organizacional salvas${isMockMode ? " (simulação local)" : ""}.`,
      );
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const handleSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setFormError(null);
    const parsedTimeout = Number.parseInt(sessionTimeout.trim(), 10);
    if (!Number.isInteger(parsedTimeout) || parsedTimeout < 15 || parsedTimeout > 1440) {
      setFormError("Informe a expiração de sessão entre 15 e 1440 minutos.");
      return;
    }
    const cleanDomain = ssoDomain.trim().toLowerCase();
    if (ssoEnabled) {
      if (ssoProvider === "none") {
        setFormError("Escolha um provedor SSO (Okta, Microsoft Entra ID ou Google Workspace SAML).");
        return;
      }
      if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(cleanDomain)) {
        setFormError("Informe um domínio corporativo válido para SSO (ex.: empresa.com.br).");
        return;
      }
    }

    saveMutation.mutate({
      mfa_policy: mfaPolicy,
      sso_enabled_demo: ssoEnabled,
      sso_provider: ssoProvider,
      sso_domain: cleanDomain,
      session_timeout_minutes: parsedTimeout,
      sod_enforced_demo: sodEnforced,
    });
  };

  return (
    <OpaqueSurface
      data-testid="settings-section-org-security"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-vt-surface-hover text-vt-graphite">
            <ShieldEllipsis aria-hidden className="size-4" />
          </span>
          <div>
            <h2 className="font-brand text-lg font-semibold tracking-h3 text-vt-graphite">
              Segurança da organização (MFA, SSO & SoD)
            </h2>
            <p className="mt-0.5 text-sm text-vt-muted-text">
              Políticas organizacionais de autenticação multifator, provedor SSO empresarial, expiração de sessão e Segregação de Funções.
            </p>
          </div>
        </div>
        {isMockMode && (
          <span className="inline-flex items-center gap-1 rounded-pill border border-dashed border-vt-warning bg-vt-warning-bg px-2.5 py-1 text-[11px] font-semibold text-vt-warning">
            <FlaskConical aria-hidden className="size-3" />
            Simulação visual (UI-HONESTY-01)
          </span>
        )}
      </div>

      {isMockMode && (
        <div className="rounded-inner-card border border-dashed border-vt-warning/60 bg-vt-warning-bg/50 px-4 py-3 text-xs leading-relaxed text-vt-graphite">
          <strong className="text-vt-warning">Honestidade de simulação:</strong> nenhum fluxo real
          SAML/OIDC nem geração de segredo TOTP/MFA é executado neste protótipo. As preferências abaixo
          são persistidas em <code className="font-mono text-[11px]">localStorage</code> para
          validação do contrato de governança organizacional.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Política de MFA */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
            Política de autenticação multifator (MFA)
          </p>
          <div
            role="radiogroup"
            aria-label="Política de MFA"
            className="grid grid-cols-1 gap-2.5 md:grid-cols-3"
          >
            {MFA_OPTIONS.map((policy) => {
              const spec = MFA_POLICY_LABELS[policy];
              const selected = mfaPolicy === policy;
              return (
                <button
                  key={policy}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`mfa-policy-${policy}`}
                  onClick={() => setMfaPolicy(policy)}
                  className={cn(
                    "flex flex-col items-start rounded-inner-card border p-3.5 text-left transition-colors",
                    selected
                      ? "border-vt-orange-deep bg-vt-orange-mist/45"
                      : "border-vt-border-subtle bg-vt-surface-subtle hover:bg-vt-surface-hover",
                  )}
                >
                  <span className="text-sm font-semibold text-vt-graphite">{spec.label}</span>
                  <span className="mt-1 text-xs leading-relaxed text-vt-muted-text">
                    {spec.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* SSO Empresarial */}
        <div className="space-y-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <KeyRound aria-hidden className="mt-0.5 size-4 text-vt-graphite" />
              <div>
                <p className="text-sm font-semibold text-vt-graphite">
                  SSO Empresarial (SAML 2.0 / OIDC · demonstrativo)
                </p>
                <p className="text-xs text-vt-muted-text">
                  Configure o provedor de identidade corporativo e o domínio verificado da organização.
                </p>
              </div>
            </div>
            <Switch
              data-testid="sso-enabled-switch"
              checked={ssoEnabled}
              onCheckedChange={(checked) => {
                setSsoEnabled(checked);
                if (checked && ssoProvider === "none") {
                  setSsoProvider("okta");
                }
              }}
              aria-label="Ativar SSO empresarial (demo)"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sso-provider-select" className="block text-xs font-semibold text-vt-graphite">
                Provedor SSO
              </label>
              <select
                id="sso-provider-select"
                value={ssoProvider}
                onChange={(e) => setSsoProvider(e.target.value as SsoProvider)}
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              >
                {SSO_OPTIONS.map((prov) => (
                  <option key={prov} value={prov}>
                    {SSO_PROVIDER_LABELS[prov]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sso-domain-input" className="block text-xs font-semibold text-vt-graphite">
                Domínio verificado (demo)
              </label>
              <input
                id="sso-domain-input"
                type="text"
                value={ssoDomain}
                onChange={(e) => setSsoDomain(e.target.value)}
                placeholder="ex.: atlasvarejo.com.br"
                className="mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-sm text-vt-graphite placeholder:font-sans placeholder:text-vt-muted-text"
              />
            </div>

            <div>
              <label
                htmlFor="session-timeout-input"
                className="block text-xs font-semibold text-vt-graphite"
              >
                Expiração da sessão (min)
              </label>
              <input
                id="session-timeout-input"
                type="number"
                min={15}
                max={1440}
                step={15}
                value={sessionTimeout}
                onChange={(e) => setSessionTimeout(e.target.value)}
                className="vt-num mt-1.5 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
              />
            </div>
          </div>
        </div>

        {/* Resumo e Toggle de SoD */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-4">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-vt-graphite" />
            <div>
              <p className="text-sm font-semibold text-vt-graphite">
                Segregação de Funções (SoD) na publicação de fluxos
              </p>
              <p className="text-xs text-vt-muted-text">
                Sincronizado com a aba Funções, RBAC & SoD em <code className="font-mono text-[11px]">/team</code>.
                Impede que o autor da última edição do rascunho publique a própria alteração em produção.
              </p>
            </div>
          </div>
          <Switch
            data-testid="settings-sod-switch"
            checked={sodEnforced}
            onCheckedChange={setSodEnforced}
            aria-label="Segregação de Funções (SoD)"
          />
        </div>

        {formError && (
          <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-vt-danger">
            <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
            {formError}
          </p>
        )}

        <div className="flex justify-end">
          <VtButton
            type="submit"
            variant="secondary"
            disabled={saveMutation.isPending}
            data-testid="save-org-security-btn"
          >
            <Save aria-hidden className="size-4" />
            Salvar segurança organizacional
          </VtButton>
        </div>
      </form>
    </OpaqueSurface>
  );
}
