"use client";

import RoleLanding from "@/components/auth/RoleLanding";
import { UserRole } from "@/types";

export default function ParentManagePage() {
  return <RoleLanding role={UserRole.PARENT} />;
}
