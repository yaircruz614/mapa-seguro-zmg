import RoleLanding from "@/components/auth/RoleLanding";
import { UserRole } from "@/types";

export default function AssistedProfilePage() {
  return <RoleLanding role={UserRole.ASSISTED} />;
}
