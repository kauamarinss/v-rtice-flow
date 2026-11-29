import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search, Workflow } from "lucide-react";
import { getApiClient } from "@/services/apiClient";
import { NAV_ITEMS } from "./nav";

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const navigate = useNavigate();
  const { data: flows = [] } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => getApiClient().listWorkflows(),
    enabled: open,
  });
  const go = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };
  const item =
    "flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 text-sm text-vt-graphite data-[selected=true]:bg-vt-orange-mist data-[selected=true]:text-vt-orange-deep";

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="vt-scrim fixed inset-0 z-50 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="vt-glass-popover fixed left-1/2 top-[18vh] z-50 w-[min(600px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden p-1.5 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <Dialog.Title className="sr-only">Paleta de comandos</Dialog.Title>
          <Command label="Paleta de comandos" loop>
            <div className="flex items-center gap-2 border-b border-vt-border-subtle px-3">
              <Search aria-hidden className="size-4 text-vt-muted-text" />
              <Command.Input
                autoFocus
                placeholder="Ir para página ou fluxo…"
                className="h-12 w-full bg-transparent text-sm text-vt-graphite outline-none placeholder:text-vt-muted-text focus-visible:shadow-none focus-visible:outline-none"
              />
              <kbd className="rounded-md border border-vt-border px-1.5 font-mono text-[11px] text-vt-muted-text">esc</kbd>
            </div>
            <Command.List className="max-h-[360px] overflow-y-auto p-1.5">
              <Command.Empty className="px-3 py-6 text-center text-sm text-vt-muted-text">Nada encontrado.</Command.Empty>
              <Command.Group heading="Navegação" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-caps [&_[cmdk-group-heading]]:text-vt-muted-text">
                {NAV_ITEMS.map((n) => (
                  <Command.Item key={n.to} value={n.label} onSelect={() => go(() => navigate({ to: n.to }))} className={item}>
                    <n.icon aria-hidden className="size-4" /> {n.label}
                  </Command.Item>
                ))}
              </Command.Group>
              {flows.length > 0 && (
                <Command.Group heading="Automações" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-caps [&_[cmdk-group-heading]]:text-vt-muted-text">
                  {flows.map((f) => (
                    <Command.Item
                      key={f.id}
                      value={`${f.code} ${f.name}`}
                      onSelect={() => go(() => navigate({ to: "/flows/$id", params: { id: f.id } }))}
                      className={item}
                    >
                      <Workflow aria-hidden className="size-4 shrink-0" />
                      <span className="font-mono text-xs">{f.code}</span>
                      <span className="truncate">{f.name}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
