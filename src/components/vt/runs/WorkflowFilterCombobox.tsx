import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Search, Workflow, X } from "lucide-react";
import { useMemo, useState } from "react";
import { GlassPopover, VtButton } from "@/components/vt/surfaces";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { cn } from "@/lib/utils";
import { getApiClient } from "@/services/apiClient";
import { queryKeys } from "@/services/queryKeys";

export interface SelectedWorkflowOption {
  id: string;
  code: string;
  name: string;
}

export interface WorkflowFilterComboboxProps {
  activeOrgId: string | null;
  enabled: boolean;
  value: string;
  selectedOption: SelectedWorkflowOption | null;
  onSelect: (option: SelectedWorkflowOption | null) => void;
}

export function WorkflowFilterCombobox({
  activeOrgId,
  enabled,
  value,
  selectedOption,
  onSelect,
}: WorkflowFilterComboboxProps) {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebouncedValue(searchText, 300).trim();

  const queryParams = useMemo(
    () => ({
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      limit: 20,
    }),
    [debouncedSearch],
  );

  const { data: workflowsPage, isFetching } = useQuery({
    queryKey: queryKeys.workflows.list(activeOrgId, queryParams),
    queryFn: () => getApiClient().listWorkflows(queryParams),
    enabled: enabled && activeOrgId !== null && open,
    placeholderData: (prev) => prev,
  });

  const options = useMemo(
    () =>
      (workflowsPage?.items ?? []).map((wf) => ({
        id: wf.id,
        code: wf.code,
        name: wf.name,
      })),
    [workflowsPage?.items],
  );
  const totalCount = workflowsPage?.total ?? options.length;

  const isFiltered = value !== "all";
  const triggerLabel =
    isFiltered && selectedOption
      ? `${selectedOption.code} — ${selectedOption.name}`
      : isFiltered
        ? value
        : "Todas as automações";

  return (
    <GlassPopover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearchText("");
        }
      }}
      align="start"
      ariaLabel="Filtrar por automação"
      className="w-[310px] p-2"
      trigger={
        <VtButton
          variant="secondary"
          role="combobox"
          aria-expanded={open}
          aria-controls="runs-workflow-combobox-list"
          aria-label="Filtrar por automação"
          data-testid="runs-workflow-filter"
          className={cn(
            "h-10 max-w-[260px] shrink-0 justify-between",
            isFiltered && "border-vt-orange-deep bg-vt-orange-mist/40",
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Workflow
              aria-hidden
              className={cn(
                "size-4 shrink-0",
                isFiltered ? "text-vt-orange-deep" : "text-vt-muted-text",
              )}
            />
            <span className="truncate">{triggerLabel}</span>
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-vt-muted-text" />
        </VtButton>
      }
    >
      <div className="space-y-2">
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-vt-muted-text"
          />
          <input
            type="text"
            autoFocus
            value={searchText}
            onChange={(ev) => setSearchText(ev.target.value)}
            aria-label="Buscar automação por código ou nome"
            data-testid="runs-workflow-filter-search"
            placeholder="Buscar automação (código ou nome)…"
            className="h-9 w-full rounded-[10px] border border-vt-border-control bg-vt-surface pl-8 pr-7 text-xs text-vt-graphite placeholder:text-vt-muted-text"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText("")}
              aria-label="Limpar busca de automação"
              className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-vt-muted-text hover:bg-vt-surface-hover hover:text-vt-graphite"
            >
              <X aria-hidden className="size-3" />
            </button>
          )}
        </div>

        <div
          id="runs-workflow-combobox-list"
          role="listbox"
          aria-label="Automações disponíveis"
          className="max-h-60 space-y-0.5 overflow-y-auto"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === "all"}
            data-testid="runs-workflow-option-all"
            onClick={() => {
              onSelect(null);
              setOpen(false);
            }}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium transition-colors",
              value === "all"
                ? "bg-vt-orange-mist/70 font-semibold text-vt-orange-deep"
                : "text-vt-graphite hover:bg-vt-surface-hover",
            )}
          >
            <span>Todas as automações</span>
            {value === "all" && <Check aria-hidden className="size-3.5 shrink-0" />}
          </button>

          <div className="my-1 h-px bg-vt-border-subtle" />

          {isFetching && options.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-vt-muted-text">Buscando automações…</p>
          ) : options.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-vt-muted-text">Nenhuma automação encontrada.</p>
          ) : (
            options.map((wf) => {
              const selected = value === wf.id;
              return (
                <button
                  key={wf.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-testid={`runs-workflow-option-${wf.id}`}
                  onClick={() => {
                    onSelect(wf);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors",
                    selected
                      ? "bg-vt-orange-mist/70 font-semibold text-vt-orange-deep"
                      : "text-vt-graphite hover:bg-vt-surface-hover",
                  )}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-mono font-semibold">{wf.code}</span> — {wf.name}
                  </span>
                  {selected && <Check aria-hidden className="size-3.5 shrink-0" />}
                </button>
              );
            })
          )}
        </div>

        {totalCount > options.length && (
          <p className="vt-num border-t border-vt-border-subtle pt-1.5 text-[11px] text-vt-muted-text">
            Exibindo {options.length} de {totalCount} — digite para filtrar
          </p>
        )}
      </div>
    </GlassPopover>
  );
}
