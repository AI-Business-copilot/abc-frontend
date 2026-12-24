import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { workspaceModules } from "@/app/navigation/modules";
import { mayNavigate } from "@/app/navigation/model";

export function useWorkspaceNavigation() {
  const { profile } = useAuth();
  const { can, isOwner, isSystemAdmin } = usePermissions();
  const activeBusiness = profile?.business?.status === "ACTIVE" && profile.business.membershipStatus === "ACTIVE";
  return workspaceModules.flatMap((module) => {
    if (!module.platform && isSystemAdmin && !activeBusiness) return [];
    const items = module.items.filter((item) => mayNavigate(item, can, Boolean(isOwner))).map((item) => ({
      ...item, label: item.labelWithout && !can(item.labelWithout.permission) ? item.labelWithout.label : item.label,
    }));
    return items.length ? [{ ...module, items }] : [];
  });
}
