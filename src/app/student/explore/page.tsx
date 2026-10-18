"use client";

import RoleLanding from "@/components/auth/RoleLanding";
import { UserRole } from "@/types";

export default function StudentExplorePage() {
  return <RoleLanding role={UserRole.STUDENT} />;
}
