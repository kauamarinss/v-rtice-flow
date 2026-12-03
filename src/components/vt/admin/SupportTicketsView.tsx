import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, Hand, LifeBuoy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/vt/StatusBadge";
import { OpaqueSurface, VtButton } from "@/components/vt/surfaces";
import { formatDateTime } from "@/lib/format";
import { getApiClient } from "@/services/apiClient";
import type {
  AdminAuditLogEntry,
  SupportTicketDemo,
  SupportTicketStatus,
} from "@/types/verticeApi";

export interface SupportTicketsViewProps {
  tickets: readonly SupportTicketDemo[];
  auditLogs: readonly AdminAuditLogEntry[];
}

export function SupportTicketsView({ tickets, auditLogs }: SupportTicketsViewProps) {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | "all">("all");
  const [mutatingTicketId, setMutatingTicketId] = useState<string | null>(null);

  const filteredTickets = useMemo(
    () =>
      statusFilter === "all"
        ? tickets
        : tickets.filter((t) => t.status === statusFilter),
    [tickets, statusFilter],
  );

  const ticketMutation = useMutation({
    mutationFn: ({
      ticketId,
      nextStatus,
    }: {
      ticketId: string;
      nextStatus: "in_progress" | "resolved";
    }) => getApiClient().resolveSupportTicketDemo(ticketId, nextStatus),
    onMutate: ({ ticketId }) => {
      setMutatingTicketId(ticketId);
    },
    onSuccess: async (updated) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-tickets"] }),
        qc.invalidateQueries({ queryKey: ["admin-overview"] }),
        qc.invalidateQueries({ queryKey: ["admin-details"] }),
      ]);
      toast.success(
        updated.status === "resolved"
          ? `Chamado ${updated.id} marcado como resolvido.`
          : `Chamado ${updated.id} assumido para atendimento.`,
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Não foi possível atualizar o chamado.");
    },
    onSettled: () => {
      setMutatingTicketId(null);
    },
  });

  return (
    <div data-testid="admin-support-section" className="grid grid-cols-12 gap-5">
      {/* Fila demonstrativa de chamados cross-tenant */}
      <OpaqueSurface variant="table" className="col-span-12 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vt-border-subtle px-6 py-4">
          <div className="flex items-center gap-2">
            <LifeBuoy aria-hidden className="size-4 text-vt-orange-deep" />
            <div>
              <h2 className="font-brand text-base font-bold text-vt-graphite">
                Fila de chamados das empresas clientes
              </h2>
              <p className="text-xs text-vt-muted-text">
                Simulação visual de atendimento cross-tenant (Modo Protótipo / Mocks Locais).
              </p>
            </div>
          </div>

          <select
            aria-label="Filtrar chamados por status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SupportTicketStatus | "all")}
            className="h-9 rounded-control border border-vt-border-control bg-vt-surface px-3 text-xs font-medium text-vt-graphite"
          >
            <option value="all">Todos ({tickets.length})</option>
            <option value="open">Abertos</option>
            <option value="in_progress">Em andamento</option>
            <option value="resolved">Resolvidos</option>
          </select>
        </div>

        <div className="divide-y divide-vt-border-subtle">
          {filteredTickets.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-vt-muted-text">
              Nenhum chamado encontrado para este filtro.
            </div>
          ) : (
            filteredTickets.map((ticket) => {
              const isBusy = mutatingTicketId === ticket.id;
              return (
                <div
                  key={ticket.id}
                  data-testid={`admin-ticket-row-${ticket.id}`}
                  className="flex flex-wrap items-start justify-between gap-4 bg-vt-surface px-6 py-4 hover:bg-vt-surface-subtle/50"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-vt-muted-text">
                        {ticket.id}
                      </span>
                      <span className="text-xs font-semibold text-vt-graphite">
                        {ticket.organization_name}
                      </span>
                      <StatusBadge kind="ticket_severity" value={ticket.severity} />
                      <StatusBadge kind="ticket_status" value={ticket.status} />
                    </div>
                    <p className="text-sm font-medium text-vt-graphite">{ticket.subject}</p>
                    <p className="vt-num text-[11px] text-vt-muted-text">
                      Aberto em {formatDateTime(ticket.created_at)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {ticket.status === "open" && (
                      <VtButton
                        size="sm"
                        variant="secondary"
                        data-testid={`admin-ticket-assume-${ticket.id}`}
                        disabled={isBusy}
                        onClick={() =>
                          ticketMutation.mutate({
                            ticketId: ticket.id,
                            nextStatus: "in_progress",
                          })
                        }
                      >
                        {isBusy ? (
                          <Loader2
                            aria-hidden
                            className="size-3.5 animate-spin motion-reduce:animate-none"
                          />
                        ) : (
                          <Hand aria-hidden className="size-3.5" />
                        )}
                        Assumir
                      </VtButton>
                    )}
                    {ticket.status !== "resolved" ? (
                      <VtButton
                        size="sm"
                        variant="primary"
                        data-testid={`admin-ticket-resolve-${ticket.id}`}
                        disabled={isBusy}
                        onClick={() =>
                          ticketMutation.mutate({
                            ticketId: ticket.id,
                            nextStatus: "resolved",
                          })
                        }
                      >
                        {isBusy ? (
                          <Loader2
                            aria-hidden
                            className="size-3.5 animate-spin motion-reduce:animate-none"
                          />
                        ) : (
                          <CheckCircle2 aria-hidden className="size-3.5" />
                        )}
                        Resolver
                      </VtButton>
                    ) : (
                      <span className="text-xs font-medium text-vt-muted-text">Concluído</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </OpaqueSurface>

      {/* Trilha de ações administrativas recentes no /admin */}
      <OpaqueSurface className="col-span-12 space-y-4 xl:col-span-5" data-testid="admin-audit-trail">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardList aria-hidden className="size-4 text-vt-muted-text" />
            <h2 className="font-brand text-base font-bold text-vt-graphite">
              Trilha administrativa recente
            </h2>
          </div>
          <span className="vt-num rounded-pill bg-vt-surface-hover px-2 py-0.5 text-[11px] font-semibold text-vt-graphite">
            {auditLogs.length} eventos
          </span>
        </div>

        <ol className="space-y-3">
          {auditLogs.slice(0, 12).map((entry) => (
            <li
              key={entry.id}
              className="rounded-inner-card border border-vt-border-subtle bg-vt-surface-subtle p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-vt-graphite">
                  {entry.target_label}
                </span>
                <span className="vt-num text-[11px] text-vt-muted-text">
                  {formatDateTime(entry.at)}
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-vt-muted-text">{entry.summary}</p>
              <p className="mt-1.5 text-[11px] font-medium text-vt-stone">
                Operador: {entry.actor}
              </p>
            </li>
          ))}
        </ol>
      </OpaqueSurface>
    </div>
  );
}
