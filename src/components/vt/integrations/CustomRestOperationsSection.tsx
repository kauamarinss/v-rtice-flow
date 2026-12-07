import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Code2, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useOptionalSession } from "@/components/vt/session";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { inferOutputSchemaFromJsonSample } from "@/lib/integrations";
import { DEFAULT_ORG_ID } from "@/lib/tenant";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";
import type {
  CapabilityRiskProfile,
  ConnectorConnection,
  CustomHttpMethod,
  CustomHttpOperationInputField,
} from "@/types/verticeApi";

export interface CustomRestOperationsSectionProps {
  connections: readonly ConnectorConnection[];
  onOperationSaved?: (connectionId: string) => void;
}

const HTTP_METHODS: readonly CustomHttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

const DEFAULT_SAMPLE_JSON = `{
  "chave_nfe": "35261108441200000176550010000804121000804121",
  "status": "autorizada",
  "valor_total_decimal": "48230.75"
}`;

export function CustomRestOperationsSection({
  connections,
  onOperationSaved,
}: CustomRestOperationsSectionProps) {
  const qc = useQueryClient();
  const session = useOptionalSession();
  const activeOrgId = session?.activeOrgId ?? DEFAULT_ORG_ID;
  const [selectedConnectionId, setSelectedConnectionId] = useState<string>(
    connections[0]?.id ?? "",
  );
  const [label, setLabel] = useState("");
  const [method, setMethod] = useState<CustomHttpMethod>("GET");
  const [path, setPath] = useState("/v1/nfe/{chave}");
  const [description, setDescription] = useState("");
  const [readsExternal, setReadsExternal] = useState(true);
  const [writesExternal, setWritesExternal] = useState(false);
  const [destructive, setDestructive] = useState(false);
  const [idempotent, setIdempotent] = useState(true);
  const [inputFields, setInputFields] = useState<CustomHttpOperationInputField[]>([
    { key: "chave_nfe", label: "Chave de acesso NF-e", type: "string", required: true },
  ]);
  const [sampleOutputJson, setSampleOutputJson] = useState(DEFAULT_SAMPLE_JSON);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (connections.length > 0 && !connections.some((c) => c.id === selectedConnectionId)) {
      setSelectedConnectionId(connections[0]!.id);
    }
  }, [connections, selectedConnectionId]);

  const inferredPreview = useMemo(
    () => inferOutputSchemaFromJsonSample(sampleOutputJson),
    [sampleOutputJson],
  );

  const upsertMutation = useMutation({
    mutationFn: async () => {
      if (!selectedConnectionId) {
        throw new Error("Crie ou selecione uma conexão API REST Personalizada primeiro.");
      }
      const riskProfile: CapabilityRiskProfile = {
        reads_external: readsExternal,
        writes_external: writesExternal,
        destructive,
        idempotent,
        declared_by: "org_override",
      };
      return getApiClient().upsertCustomHttpOperation(selectedConnectionId, {
        label: label.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        method,
        path: path.trim(),
        risk_profile: riskProfile,
        input_fields: inputFields.filter((f) => f.key.trim().length > 0),
        ...(sampleOutputJson.trim() ? { sample_output_json: sampleOutputJson.trim() } : {}),
      });
    },
    onSuccess: (cap) => {
      setFormError(null);
      setLabel("");
      setDescription("");
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.all(activeOrgId) });
      void qc.invalidateQueries({ queryKey: queryKeys.integrations.connector("custom-rest-api") });
      toast.success(
        `Operação "${cap.label}" (${cap.key}) registrada e disponível no Editor e nos Agentes.`,
      );
      onOperationSaved?.(selectedConnectionId);
    },
    onError: (err: Error) => {
      setFormError(err.message || "Não foi possível salvar a operação nomeada.");
    },
  });

  if (connections.length === 0) {
    return null;
  }

  return (
    <OpaqueSurface
      variant="card"
      data-testid="custom-rest-operations-builder"
      className="space-y-4 border-vt-orange-deep/25"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-pill bg-vt-orange-mist px-2.5 py-0.5 text-[11px] font-semibold text-vt-orange-deep">
            <Code2 aria-hidden className="size-3" />
            Operações REST Nomeadas (Reutilizáveis)
          </span>
          <h2 className="mt-1.5 font-brand text-base font-bold text-vt-graphite">
            Cadastrar operação tipada para esta conexão
          </h2>
          <p className="mt-0.5 text-xs text-vt-muted-text">
            Defina endpoint, perfil de risco, campos de entrada e JSON de exemplo de saída. A
            operação aparece imediatamente no Editor Visual e no Estúdio de Agentes.
          </p>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-inner-card border border-vt-danger/30 bg-vt-danger-bg px-3.5 py-2.5 text-xs font-medium text-vt-danger"
        >
          {formError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div>
          <label
            htmlFor="custom-op-connection"
            className="block text-xs font-semibold text-vt-graphite"
          >
            Conexão API REST
          </label>
          <select
            id="custom-op-connection"
            data-testid="custom-op-connection-select"
            value={selectedConnectionId}
            onChange={(ev) => setSelectedConnectionId(ev.target.value)}
            className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs text-vt-graphite"
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.account_label} ({c.environment})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="custom-op-label" className="block text-xs font-semibold text-vt-graphite">
            Nome da operação <span className="text-vt-danger">*</span>
          </label>
          <input
            id="custom-op-label"
            data-testid="custom-op-label-input"
            type="text"
            value={label}
            onChange={(ev) => setLabel(ev.target.value)}
            placeholder="Ex.: Consultar NF-e por chave"
            className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 text-sm text-vt-graphite"
          />
        </div>

        <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-2 md:col-span-2">
          <div>
            <label
              htmlFor="custom-op-method"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Método
            </label>
            <select
              id="custom-op-method"
              data-testid="custom-op-method-select"
              value={method}
              onChange={(ev) => {
                const next = ev.target.value as CustomHttpMethod;
                setMethod(next);
                const isWrite = next !== "GET";
                setWritesExternal(isWrite);
                setDestructive(next === "DELETE");
                setIdempotent(next === "GET" || next === "PUT");
              }}
              className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs font-semibold text-vt-graphite"
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="custom-op-path"
              className="block text-xs font-semibold text-vt-graphite"
            >
              Path relativo <span className="text-vt-danger">*</span>
            </label>
            <input
              id="custom-op-path"
              data-testid="custom-op-path-input"
              type="text"
              value={path}
              onChange={(ev) => setPath(ev.target.value)}
              placeholder="/v1/nfe/{chave}"
              className="mt-1 h-10 w-full rounded-control border border-vt-border-control bg-vt-surface px-3 font-mono text-xs text-vt-graphite"
            />
          </div>
        </div>

        {/* Perfil de risco */}
        <div className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 md:col-span-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-vt-graphite">
            <ShieldAlert aria-hidden className="size-3.5 text-vt-muted-text" />
            Perfil de risco (`CapabilityRiskProfile`)
          </p>
          <div className="flex flex-wrap gap-4 text-xs text-vt-graphite">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={readsExternal}
                onChange={(ev) => setReadsExternal(ev.target.checked)}
                className="accent-vt-orange-deep"
              />
              Lê dados externos (`reads_external`)
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={writesExternal}
                onChange={(ev) => setWritesExternal(ev.target.checked)}
                className="accent-vt-orange-deep"
              />
              Escreve em sistema externo (`writes_external`)
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={destructive}
                onChange={(ev) => setDestructive(ev.target.checked)}
                className="accent-vt-orange-deep"
              />
              Destrutiva (`destructive`)
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={idempotent}
                onChange={(ev) => setIdempotent(ev.target.checked)}
                className="accent-vt-orange-deep"
              />
              Idempotente (`idempotent`)
            </label>
          </div>
        </div>

        {/* Campos de entrada */}
        <div className="space-y-2 rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5 md:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-vt-graphite">
              Campos de entrada (`input_schema`)
            </p>
            <VtButton
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                setInputFields((prev) => [
                  ...prev,
                  {
                    key: `param_${prev.length + 1}`,
                    label: `Parâmetro ${prev.length + 1}`,
                    type: "string",
                    required: false,
                  },
                ])
              }
            >
              <Plus aria-hidden className="size-3.5" />
              Campo
            </VtButton>
          </div>
          <div className="space-y-2">
            {inputFields.map((field, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_110px_auto_auto]"
              >
                <input
                  type="text"
                  aria-label={`Chave do campo ${idx + 1}`}
                  value={field.key}
                  onChange={(ev) =>
                    setInputFields((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, key: ev.target.value } : item)),
                    )
                  }
                  placeholder="chave_campo"
                  className="h-9 rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 font-mono text-xs"
                />
                <input
                  type="text"
                  aria-label={`Rótulo do campo ${idx + 1}`}
                  value={field.label}
                  onChange={(ev) =>
                    setInputFields((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, label: ev.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Rótulo legível"
                  className="h-9 rounded-[10px] border border-vt-border-control bg-vt-surface px-2.5 text-xs"
                />
                <select
                  aria-label={`Tipo do campo ${idx + 1}`}
                  value={field.type}
                  onChange={(ev) =>
                    setInputFields((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? {
                              ...item,
                              type: ev.target.value as CustomHttpOperationInputField["type"],
                            }
                          : item,
                      ),
                    )
                  }
                  className="h-9 rounded-[10px] border border-vt-border-control bg-vt-surface px-2 text-xs"
                >
                  <option value="string">string</option>
                  <option value="integer">integer</option>
                  <option value="number">number</option>
                  <option value="boolean">boolean</option>
                </select>
                <label className="inline-flex items-center gap-1 text-xs text-vt-graphite">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(ev) =>
                      setInputFields((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, required: ev.target.checked } : item,
                        ),
                      )
                    }
                    className="accent-vt-orange-deep"
                  />
                  Obrig.
                </label>
                <button
                  type="button"
                  aria-label={`Remover campo ${field.key}`}
                  onClick={() => setInputFields((prev) => prev.filter((_, i) => i !== idx))}
                  className="flex size-9 items-center justify-center rounded-[10px] text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-danger"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* JSON de exemplo de saída para inferir output_schema */}
        <div className="space-y-1.5 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="custom-op-sample-json"
              className="text-xs font-semibold text-vt-graphite"
            >
              JSON de exemplo de saída (infere `output_schema` automaticamente)
            </label>
            {inferredPreview ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-vt-success">
                <CheckCircle2 aria-hidden className="size-3" />
                {inferredPreview.sample_output_fields.length} campo(s) inferido(s)
              </span>
            ) : (
              <span className="text-[11px] font-medium text-vt-danger">
                JSON inválido (informe um objeto JSON)
              </span>
            )}
          </div>
          <textarea
            id="custom-op-sample-json"
            data-testid="custom-op-sample-json"
            rows={4}
            value={sampleOutputJson}
            onChange={(ev) => setSampleOutputJson(ev.target.value)}
            className="w-full rounded-control border border-vt-border-control bg-vt-surface px-3 py-2 font-mono text-xs text-vt-graphite"
          />
        </div>
      </div>

      <div className="flex justify-end border-t border-vt-border-subtle pt-3">
        <VtButton
          type="button"
          variant="primary"
          size="sm"
          data-testid="save-custom-http-op-btn"
          disabled={upsertMutation.isPending || !label.trim() || !path.trim()}
          onClick={() => upsertMutation.mutate()}
        >
          <Plus aria-hidden className="size-3.5" />
          {upsertMutation.isPending ? "Salvando operação…" : "Salvar operação nomeada"}
        </VtButton>
      </div>
    </OpaqueSurface>
  );
}
