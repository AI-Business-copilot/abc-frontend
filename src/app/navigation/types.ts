import type { LucideIcon } from "lucide-react";

export interface WorkspaceLink {
  to: string;
  label: string;
  all?: string[];
  any?: string[][];
  ownerOnly?: boolean;
  end?: boolean;
  labelWithout?: { permission: string; label: string };
}

export interface WorkspaceModule {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: "primary" | "teal" | "blue" | "amber";
  platform?: boolean;
  items: WorkspaceLink[];
}
