import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, FlaskConical, KeyRound, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { VtButton } from "@/components/vt/surfaces";
import { useOptionalSession } from "@/components/vt/session";
import {
  CEO_DEMO_EMAIL,
  CEO_DEMO_NAME,
  CEO_DEMO_PASSCODE,
} from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { getPrototypeTools } from "@/services/apiClient";

export interface CeoAccessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUnlocked?: () => void;
}

/**
 * Modal 100% opaco (#FFFFFF) exigindo a senha demonstrativa do Fundador & CEO (Kauã Marins)
 * para liberar o modo de avaliação multi-perfil em ambiente de protótipo.
 */
export function CeoAccessModal({
  open,
  onOpenChange,
  onUnlocked,
}: CeoAccessModalProps) {
  const session = useOptionalSession();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPasscode("");
    setError(null);
    setSubmitting(false);
  }, [open]);

  const handleSubmit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const trimmed = passcode.trim();
    if (!trimmed) {
      setError("Informe a senha demonstrativa do CEO para continuar.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (session) {
        await session.unlockCeoTestMode(trimmed);
      } else {
        await getPrototypeTools().unlockCeoTestMode(trimmed);
      }
      toast.success(
        `Acesso executivo liberado — ${CEO_DEMO_NAME} (Fundador & CEO · Vértice).`,
      );
      onOpenChange(false);
      onUnlocked?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Senha demonstrativa inválida para o acesso executivo.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim vt-scrim-motion fixed inset-0 z-50" />
        <Dialog.Content
          data-testid="ceo-access-modal"
          aria-describedby="ceo-access-description"
          className="vt-surface-opaque vt-modal-panel fixed left-1/2 top-1/2 z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-modal border border-vt-border bg-vt-surface p-0 text-vt-graphite shadow-vt-overlay outline-none"
        >
          <div className="flex items-start justify-between gap-4 border-b border-vt-border-subtle bg-vt-surface px-6 py-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-vt-orange-mist text-vt-orange-deep">
                <ShieldCheck aria-hidden className="size-5" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-caps text-vt-muted-text">
                  Acesso de teste · Plataforma Vértice
                </p>
                <Dialog.Title className="mt-0.5 font-brand text-lg font-bold tracking-h3 text-vt-graphite">
                  Autenticação executiva (CEO)
                </Dialog.Title>
                <Dialog.Description
                  id="ceo-access-description"
                  className="mt-1 text-xs leading-relaxed text-vt-muted-text"
                >
                  A troca entre perfis e o Painel Executivo Vértice são exclusivos de{" "}
                  <strong className="font-semibold text-vt-graphite">{CEO_DEMO_NAME}</strong>{" "}
                  (Fundador &amp; CEO · Vértice).
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <VtButton size="icon" variant="ghost" aria-label="Fechar modal de acesso CEO">
                <X className="size-4" />
              </VtButton>
            </Dialog.Close>
          </div>

          <form onSubmit={(ev) => void handleSubmit(ev)} noValidate className="bg-vt-surface">
            <div className="space-y-4 px-6 py-5">
              {/* Identidade executiva */}
              <div className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-vt-graphite">{CEO_DEMO_NAME}</span>
                  <span className="rounded-pill bg-vt-orange-mist px-2 py-0.5 text-[10px] font-bold text-vt-orange-deep">
                    CEO · Vértice
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-vt-muted-text">
                  {CEO_DEMO_EMAIL}
                </p>
              </div>

              <div>
                <label
                  htmlFor="ceo-passcode-input"
                  className="mb-1.5 block text-[13px] font-semibold text-vt-graphite"
                >
                  Senha demonstrativa do CEO
                </label>
                <div className="relative">
                  <KeyRound
                    aria-hidden
                    className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-vt-muted-text"
                  />
                  <input
                    id="ceo-passcode-input"
                    data-testid="ceo-passcode-input"
                    type="password"
                    autoFocus
                    value={passcode}
                    onChange={(ev) => {
                      setPasscode(ev.target.value);
                      if (error) setError(null);
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "ceo-passcode-error" : "ceo-passcode-hint"}
                    placeholder="Digite a senha de teste do CEO"
                    className={cn(
                      "h-10 w-full rounded-control border bg-vt-surface pl-10 pr-3.5 text-sm text-vt-graphite placeholder:text-vt-muted-text transition-colors",
                      error ? "border-vt-danger" : "border-vt-border-control",
                    )}
                  />
                </div>
                {error && (
                  <p
                    id="ceo-passcode-error"
                    data-testid="ceo-passcode-error"
                    role="alert"
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-vt-danger"
                  >
                    <AlertCircle aria-hidden className="size-3.5 shrink-0" />
                    {error}
                  </p>
                )}
              </div>

              {/* Dica explícita de ambiente de teste (UI-HONESTY-01) */}
              <div
                id="ceo-passcode-hint"
                role="note"
                className="flex items-start gap-2 rounded-inner-card border border-dashed border-vt-warning bg-vt-warning-bg/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-vt-graphite"
              >
                <FlaskConical aria-hidden className="mt-0.5 size-3.5 shrink-0 text-vt-warning" />
                <p>
                  <strong className="font-semibold">Ambiente de teste (Mocks Locais):</strong>{" "}
                  utilize a senha demonstrativa{" "}
                  <code className="rounded bg-vt-surface px-1.5 py-0.5 font-mono font-semibold text-vt-graphite">
                    {CEO_DEMO_PASSCODE}
                  </code>{" "}
                  para destravar a avaliação multi-perfil. Em produção, o acesso é validado no
                  backend FastAPI com MFA obrigatório.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-vt-border-subtle bg-vt-surface px-6 py-4">
              <VtButton
                type="button"
                variant="ghost"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </VtButton>
              <VtButton
                type="submit"
                variant="primary"
                data-testid="ceo-passcode-submit-btn"
                disabled={submitting}
              >
                <ShieldCheck aria-hidden className="size-4" />
                {submitting ? "Verificando…" : "Desbloquear acesso CEO"}
              </VtButton>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
