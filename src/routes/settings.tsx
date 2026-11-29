import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { PageHeader } from "@/components/vt/PageHeader";
import { Switch } from "@/components/ui/switch";
import { usePreferences } from "@/components/vt/preferences";
import { MOCK_STORE_KEY } from "@/services/mockVerticeApiClient";
import { isMockMode } from "@/services/apiClient";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Configurações — Vértice" },
      { name: "description", content: "Preferências de exibição e dados do protótipo Vértice." },
      { property: "og:title", content: "Configurações — Vértice" },
      { property: "og:description", content: "Preferências de exibição e dados do protótipo Vértice." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { reduceTransparency, setReduceTransparency } = usePreferences();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader title="Configurações" description="Preferências de exibição e ambiente." />
      <div className="grid max-w-3xl gap-[18px]">
        <OpaqueSurface>
          <div className="flex items-center justify-between gap-6">
            <div>
              <h2 className="text-lg font-semibold tracking-h3">Reduzir transparência</h2>
              <p className="text-sm text-vt-muted-text">Troca o vidro fosco da navegação e dos menus por superfícies sólidas.</p>
            </div>
            <Switch checked={reduceTransparency} onCheckedChange={setReduceTransparency} aria-label="Reduzir transparência" />
          </div>
        </OpaqueSurface>
        <OpaqueSurface>
          <h2 className="text-lg font-semibold tracking-h3">Ambiente</h2>
          <p className="mt-1 text-sm text-vt-muted-text">
            {isMockMode
              ? "Modo Protótipo (Mocks Locais): dados ficam apenas neste navegador. Nenhuma segurança, criptografia ou execução externa é homologada pelo servidor."
              : "Conectado ao servidor Vértice."}
          </p>
          {isMockMode && (
            <VtButton
              className="mt-4"
              variant="destructive"
              size="sm"
              onClick={() => {
                localStorage.removeItem(MOCK_STORE_KEY);
                void qc.invalidateQueries();
                toast.success("Dados de exemplo restaurados");
              }}
            >
              Restaurar dados de exemplo
            </VtButton>
          )}
        </OpaqueSurface>
      </div>
    </>
  );
}
