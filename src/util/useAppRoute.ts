import { useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { type Role, storeRole } from "./roleRoute";

// Route elements supply the role and invitation flag; React Router owns matching.
export function useAppRoute(
  role: Role,
  isInvitationRoute: boolean,
  isChatRoute = false,
  isSharedRoute = false,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  useEffect(() => {
    if (!isInvitationRoute && !isChatRoute && !isSharedRoute) storeRole(role);
  }, [isInvitationRoute, isChatRoute, isSharedRoute, role]);

  function chooseRole(next: Role) {
    if (isInvitationRoute) return;
    navigate({
      pathname: `/${next}`,
      search: location.search,
      hash: location.hash,
    }, { replace: true });
  }

  return {
    location,
    navigate,
    role,
    chooseRole,
    isInvitationRoute,
    workspaceId: searchParams.get("workspace"),
    invitationToken: searchParams.get("token"),
  };
}
