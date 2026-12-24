// Compatibility entry point for existing screens and consumers.
export type { WorkspaceLink, WorkspaceModule } from "@/app/navigation/types";
export { workspaceModules } from "@/app/navigation/modules";
export { currentModule, mayNavigate } from "@/app/navigation/model";
export { useWorkspaceNavigation } from "@/hooks/use-workspace-navigation";
