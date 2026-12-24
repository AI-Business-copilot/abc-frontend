import type { WorkspaceLink, WorkspaceModule } from "./types";

export function mayNavigate(item: WorkspaceLink, can: (permission: string) => boolean, isOwner: boolean) {
  return (!item.ownerOnly || isOwner) && (!item.all || item.all.every(can)) && (!item.any || item.any.some((group) => group.every(can)));
}

export function currentModule(modules: WorkspaceModule[], pathname: string) {
  // Match the longest known route; root links also identify record/create screens.
  return modules.flatMap((module) => module.items.map((item) => ({ module, item })))
    .filter(({ item }) => item.to === pathname || (item.to !== "/app" && pathname.startsWith(`${item.to}/`)))
    .sort((a, b) => b.item.to.length - a.item.to.length)[0]?.module;
}
