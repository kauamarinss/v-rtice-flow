import {
  AgentToolsBinding,
  type AgentToolsBindingProps,
} from "@/components/vt/agents/AgentToolsBinding";

export type AgentToolsTabProps = AgentToolsBindingProps;

export function AgentToolsTab(props: AgentToolsTabProps) {
  return (
    <div data-testid="studio-panel-tools">
      <AgentToolsBinding {...props} />
    </div>
  );
}
