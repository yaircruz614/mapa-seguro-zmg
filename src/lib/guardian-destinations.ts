export type GuardianDestinationStatus =
  | "PENDING"
  | "ACCEPTED"
  | "IN_PROGRESS"
  | "ARRIVED"
  | "CANCELLED"
  | "EXPIRED";

export type GuardianDestinationTransition = {
  status: "ACCEPTED" | "IN_PROGRESS" | "ARRIVED";
  timestamp: "accepted_at" | "started_at" | "arrived_at";
  actionLabel: string;
};

const transitions: Partial<
  Record<GuardianDestinationStatus, GuardianDestinationTransition>
> = {
  PENDING: {
    status: "ACCEPTED",
    timestamp: "accepted_at",
    actionLabel: "Aceptar destino",
  },
  ACCEPTED: {
    status: "IN_PROGRESS",
    timestamp: "started_at",
    actionLabel: "Iniciar recorrido",
  },
  IN_PROGRESS: {
    status: "ARRIVED",
    timestamp: "arrived_at",
    actionLabel: "Marcar llegada",
  },
};

export function getGuardianDestinationTransition(
  status: GuardianDestinationStatus
): GuardianDestinationTransition | null {
  return transitions[status] ?? null;
}

export function isGuardianDestinationExpired(
  expiresAt: string,
  now = Date.now()
): boolean {
  const expirationTime = Date.parse(expiresAt);
  return !Number.isFinite(expirationTime) || expirationTime <= now;
}

export function getGuardianDestinationStatusLabel(
  status: GuardianDestinationStatus,
  isExpired: boolean
): string {
  if (isExpired && status !== "ARRIVED" && status !== "CANCELLED") {
    return "Vencido";
  }

  const labels: Record<GuardianDestinationStatus, string> = {
    PENDING: "Pendiente",
    ACCEPTED: "Aceptado",
    IN_PROGRESS: "En camino",
    ARRIVED: "Llegaste",
    CANCELLED: "Cancelado",
    EXPIRED: "Vencido",
  };
  return labels[status];
}
