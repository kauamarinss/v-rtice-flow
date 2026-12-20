import {
  Bot,
  FileCheck2,
  FileCode2,
  FileText,
  Link2,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Warehouse,
  X,
} from "lucide-react";
import { VtButton } from "@/components/vt/surfaces";
import { formatCentsBRL, formatDateTime, formatDecimalPtBr } from "@/lib/format";
import { isMockMode } from "@/services/apiClient";
import type { ApprovalBatchItem, GenericEvidenceField } from "@/types/verticeApi";

const nf = new Intl.NumberFormat("pt-BR");

function formatGenericFieldValue(field: GenericEvidenceField): {
  text: string;
  className: string;
} {
  switch (field.format) {
    case "money_cents": {
      const trimmed = field.value.trim();
      if (/^-?\d+$/.test(trimmed)) {
        return {
          text: formatCentsBRL(Number.parseInt(trimmed, 10)),
          className: "vt-num font-semibold text-vt-graphite",
        };
      }
      return { text: field.value, className: "vt-num font-semibold text-vt-graphite" };
    }
    case "decimal":
      return {
        text: formatDecimalPtBr(field.value),
        className: "vt-num font-semibold text-vt-graphite",
      };
    case "date":
      return {
        text: Number.isNaN(Date.parse(field.value)) ? field.value : formatDateTime(field.value),
        className: "vt-num text-vt-muted-text",
      };
    case "code":
      return {
        text: field.value,
        className:
          "break-all rounded-sm bg-vt-surface-subtle px-2 py-0.5 font-mono text-[11px] text-vt-graphite",
      };
    case "text":
    default:
      return { text: field.value, className: "text-right font-medium text-vt-graphite" };
  }
}

export interface GroundedEvidenceBoxProps {
  item: ApprovalBatchItem;
  onClose?: () => void;
}

export function GroundedEvidenceBox({ item, onClose }: GroundedEvidenceBoxProps) {
  const { evidence } = item;

  return (
    <section
      aria-label={`Evidência auditável do item ${item.sku}`}
      className="rounded-inner-card border border-vt-border bg-vt-surface p-4 text-vt-graphite shadow-vt-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-vt-border-subtle pb-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-pill bg-vt-ai-bg px-2.5 py-0.5 text-xs font-semibold text-vt-ai">
              <Bot aria-hidden className="size-3.5" />
              Evidência ancorada ·{" "}
              {evidence.kind === "three_way_match"
                ? "3-Way Match"
                : evidence.kind === "stock_turnover"
                  ? "Giro & Cobertura"
                  : "Evidência estruturada"}
            </span>
            <span className="font-mono text-xs font-semibold text-vt-graphite">{item.sku}</span>
            {isMockMode && (
              <span className="rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-medium text-vt-muted-text">
                Simulação visual de interface (Mocks Locais)
              </span>
            )}
          </div>
          {evidence.divergence_summary && (
            <p className="mt-2 text-sm text-vt-graphite">{evidence.divergence_summary}</p>
          )}
        </div>
        {onClose && (
          <VtButton
            size="sm"
            variant="ghost"
            onClick={onClose}
            aria-label={`Fechar evidência de ${item.sku}`}
          >
            <X className="size-4" />
            Fechar
          </VtButton>
        )}
      </div>

      {evidence.kind === "three_way_match" ? (
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <FileCode2 aria-hidden className="size-4 text-vt-info" />
              1. XML da NFe (parse_nfe)
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Nota / Série</dt>
                <dd className="font-semibold text-vt-graphite">
                  {evidence.nfe_xml.invoice_number}
                </dd>
              </div>
              <div>
                <dt className="text-vt-muted-text">Chave de acesso SEFAZ (44 dígitos)</dt>
                <dd className="mt-0.5 break-all rounded-sm bg-vt-surface-subtle px-2 py-1 font-mono text-[11px] text-vt-graphite">
                  {evidence.nfe_xml.access_key}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">NCM</dt>
                <dd className="font-mono text-vt-graphite">{evidence.nfe_xml.ncm}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Qtd. faturada</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatDecimalPtBr(evidence.nfe_xml.billed_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Preço unit. NFe</dt>
                <dd className="vt-num font-semibold text-vt-warning">
                  {formatCentsBRL(evidence.nfe_xml.unit_price_cents)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Emissão</dt>
                <dd className="vt-num text-vt-muted-text">
                  {formatDateTime(evidence.nfe_xml.issued_at)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <FileCheck2 aria-hidden className="size-4 text-vt-graphite" />
              2. Pedido de Compra (fetch_po)
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Nº Pedido ERP</dt>
                <dd className="font-mono font-semibold text-vt-graphite">
                  {evidence.purchase_order.po_number}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Comprador</dt>
                <dd className="text-right text-vt-graphite">{evidence.purchase_order.buyer}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Qtd. contratada</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatDecimalPtBr(evidence.purchase_order.ordered_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Preço contratado</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatCentsBRL(evidence.purchase_order.contracted_price_cents)}
                </dd>
              </div>
              <div className="pt-1">
                <dt className="text-vt-muted-text">Tolerância parametrizada</dt>
                <dd className="mt-0.5 rounded-sm bg-vt-surface-subtle px-2 py-1 text-[11px] font-medium text-vt-graphite">
                  {evidence.purchase_order.tolerance_rule}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <PackageCheck aria-hidden className="size-4 text-vt-success" />
              3. Recebimento na Doca (fetch_receipt)
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">ID Conferência WMS</dt>
                <dd className="font-mono font-semibold text-vt-graphite">
                  {evidence.dock_receipt.receipt_id}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Doca / CD</dt>
                <dd className="text-right text-vt-graphite">{evidence.dock_receipt.dock}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Conferente</dt>
                <dd className="text-right text-vt-graphite">{evidence.dock_receipt.inspector}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Qtd. recebida física</dt>
                <dd className="vt-num font-semibold text-vt-success">
                  {formatDecimalPtBr(evidence.dock_receipt.received_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Avarias / recusas</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.dock_receipt.damaged_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Conferido em</dt>
                <dd className="vt-num text-vt-muted-text">
                  {formatDateTime(evidence.dock_receipt.received_at)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : evidence.kind === "stock_turnover" ? (
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <Warehouse aria-hidden className="size-4 text-vt-info" />
              1. Posição Física no WMS
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Depósito / Endereço</dt>
                <dd className="text-right font-semibold text-vt-graphite">
                  {evidence.wms_position.warehouse}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Estoque livre</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatDecimalPtBr(evidence.wms_position.free_stock_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Em trânsito</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.wms_position.in_transit_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Estoque de segurança</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.wms_position.safety_stock_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Cobertura atual</dt>
                <dd className="vt-num font-semibold text-vt-warning">
                  {formatDecimalPtBr(evidence.wms_position.coverage_days_decimal)} dias
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <TrendingUp aria-hidden className="size-4 text-vt-graphite" />
              2. Histórico de Giro (30/60/90d)
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Classificação ABC</dt>
                <dd className="font-semibold text-vt-graphite">
                  Curva {evidence.turnover_history.abc_class}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Consumo médio/dia</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatDecimalPtBr(evidence.turnover_history.avg_daily_consumption)} {item.unit}
                  /dia
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Saídas 30 dias</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.turnover_history.consumed_30d)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Saídas 60 dias</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.turnover_history.consumed_60d)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Saídas 90 dias</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.turnover_history.consumed_90d)} {item.unit}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <ShieldCheck aria-hidden className="size-4 text-vt-success" />
              3. Política de Reposição e Alçada
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Fornecedor homologado</dt>
                <dd className="text-right font-semibold text-vt-graphite">
                  {evidence.replenishment_policy.supplier_name}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Lead time contratual</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {nf.format(evidence.replenishment_policy.lead_time_days)} dias
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Lote mínimo</dt>
                <dd className="vt-num text-vt-graphite">
                  {formatDecimalPtBr(evidence.replenishment_policy.min_lot_qty)} {item.unit}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-vt-muted-text">Teto orçamentário</dt>
                <dd className="vt-num font-semibold text-vt-graphite">
                  {formatCentsBRL(evidence.replenishment_policy.budget_cap_cents)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      ) : (
        <div
          data-testid="generic-evidence-box"
          className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3"
        >
          <div
            className={
              evidence.sources && evidence.sources.length > 0
                ? "rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5 lg:col-span-2"
                : "rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5 lg:col-span-3"
            }
          >
            <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
              <FileText aria-hidden className="size-4 text-vt-info" />
              Dados da evidência
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
              {evidence.fields.map((field, idx) => {
                const formatted = formatGenericFieldValue(field);
                return (
                  <div
                    key={`${field.label}-${idx}`}
                    className="flex items-start justify-between gap-2 border-b border-vt-border-subtle/60 pb-1.5 last:border-b-0"
                  >
                    <dt className="text-vt-muted-text">{field.label}</dt>
                    <dd className={formatted.className}>{formatted.text}</dd>
                  </div>
                );
              })}
            </dl>
          </div>

          {evidence.sources && evidence.sources.length > 0 && (
            <div className="rounded-[12px] border border-vt-border-subtle bg-vt-surface p-3.5">
              <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-caps text-vt-muted-text">
                <Link2 aria-hidden className="size-4 text-vt-graphite" />
                Fontes auditáveis
              </div>
              <ul className="space-y-2 text-xs">
                {evidence.sources.map((src, idx) => (
                  <li
                    key={`${src.label}-${idx}`}
                    className="rounded-sm bg-vt-surface-subtle px-2.5 py-1.5"
                  >
                    <p className="font-semibold text-vt-graphite">{src.label}</p>
                    {src.ref && (
                      <p className="mt-0.5 break-all font-mono text-[11px] text-vt-muted-text">
                        {src.ref}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
