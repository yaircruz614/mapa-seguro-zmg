"use client";

import RoleLanding from "@/components/auth/RoleLanding";
import { UserRole } from "@/types";

export default function TutorDashboardPage() {
  return <RoleLanding role={UserRole.TUTOR} />;
}
