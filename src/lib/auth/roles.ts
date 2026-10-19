import { UserRole } from "@/types";

export const roleDestinations: Record<UserRole, string> = {
  [UserRole.ADMIN]: "/admin/dashboard",
  [UserRole.TUTOR]: "/parent/manage",
  [UserRole.STUDENT]: "/student/explore",
  [UserRole.PARENT]: "/parent/manage",
  [UserRole.ASSISTED]: "/assisted/profile",
};

export function roleCanAccessPath(role: UserRole, pathname: string): boolean {
  if (pathname.startsWith("/admin")) return role === UserRole.ADMIN;
  if (pathname.startsWith("/tutor")) return role === UserRole.TUTOR;
  if (pathname.startsWith("/student")) return role === UserRole.STUDENT;
  if (pathname.startsWith("/parent")) return role === UserRole.PARENT || role === UserRole.TUTOR;
  if (pathname.startsWith("/assisted")) return role === UserRole.ASSISTED;
  return true;
}
