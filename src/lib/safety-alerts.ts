export type SafetyAlertType = "SOS" | "HELP_REQUEST";

export type SafetyAlertStatus = "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";

export type SafetyAlertRecord = {
  id: string;
  dependentId: string;
  alertType: SafetyAlertType;
  status: SafetyAlertStatus;
  message: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SafetyAlertTriggerInput = {
  alertType?: SafetyAlertType;
  message?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
};

type SafetyAlertRow = {
  id: string;
  dependent_id: string;
  alert_type: SafetyAlertType;
  status: SafetyAlertStatus;
  message: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

type RpcErrorLike = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
} | null;

type SelectQueryBuilder = {
  eq(column: string, value: unknown): SelectQueryBuilder;
  order(column: string, options?: { ascending?: boolean }): SelectQueryBuilder;
  limit?(count: number): PromiseLike<{ data: unknown[] | null; error: RpcErrorLike }>;
  then<TResult1 = { data: unknown[] | null; error: RpcErrorLike }, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown[] | null; error: RpcErrorLike }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2>;
};

export type SafetyAlertSupabaseClient = {
  auth: {
    getUser(): Promise<{
      data: { user: { id: string } | null };
      error: RpcErrorLike;
    }>;
  };
  from(table: string): {
    select(columns?: string): SelectQueryBuilder;
  };
  rpc(
    fn: string,
    args?: Record<string, unknown>
  ): Promise<{ data: unknown; error: RpcErrorLike }>;
};

export const SAFETY_ALERT_COLUMNS =
  "id, dependent_id, alert_type, status, message, latitude, longitude, accuracy, acknowledged_by, acknowledged_at, resolved_by, resolved_at, created_at, updated_at";

export function getSafetyAlertStatusLabel(status: SafetyAlertStatus): string {
  const labels: Record<SafetyAlertStatus, string> = {
    ACTIVE: "Activa — requiere atención",
    ACKNOWLEDGED: "En atención por responsable",
    RESOLVED: "Atendida / resuelta",
  };
  return labels[status];
}

export function getSafetyAlertTypeLabel(alertType: SafetyAlertType): string {
  return alertType === "HELP_REQUEST" ? "Solicitud de apoyo" : "Alerta SOS urgente";
}

export function countPendingSafetyAlerts(
  alerts: Pick<SafetyAlertRecord, "status">[]
): number {
  return alerts.filter(
    (alert) => alert.status === "ACTIVE" || alert.status === "ACKNOWLEDGED"
  ).length;
}

export function validateSafetyAlertInput(
  input: SafetyAlertTriggerInput
):
  | {
      valid: true;
      normalized: {
        alertType: SafetyAlertType;
        message: string | null;
        latitude: number | null;
        longitude: number | null;
        accuracy: number | null;
      };
    }
  | { valid: false; error: string } {
  const alertType = input.alertType ?? "SOS";
  if (alertType !== "SOS" && alertType !== "HELP_REQUEST") {
    return { valid: false, error: "Selecciona un tipo de alerta válido." };
  }

  const trimmedMessage = typeof input.message === "string" ? input.message.trim() : "";
  if (trimmedMessage.length > 300) {
    return {
      valid: false,
      error: "La nota opcional no puede superar los 300 caracteres.",
    };
  }

  const hasLat = input.latitude !== null && input.latitude !== undefined;
  const hasLng = input.longitude !== null && input.longitude !== undefined;
  if (hasLat !== hasLng) {
    return {
      valid: false,
      error: "Las coordenadas de ubicación están incompletas.",
    };
  }

  let latitude: number | null = null;
  let longitude: number | null = null;
  let accuracy: number | null = null;

  if (hasLat && hasLng) {
    const latNum = Number(input.latitude);
    const lngNum = Number(input.longitude);
    if (
      !Number.isFinite(latNum) ||
      !Number.isFinite(lngNum) ||
      latNum < -90 ||
      latNum > 90 ||
      lngNum < -180 ||
      lngNum > 180
    ) {
      return {
        valid: false,
        error: "Las coordenadas de ubicación adjuntas no son válidas.",
      };
    }
    latitude = latNum;
    longitude = lngNum;

    if (input.accuracy !== null && input.accuracy !== undefined) {
      const accNum = Number(input.accuracy);
      if (Number.isFinite(accNum) && accNum >= 0 && accNum <= 10000) {
        accuracy = accNum;
      }
    }
  }

  return {
    valid: true,
    normalized: {
      alertType,
      message: trimmedMessage.length > 0 ? trimmedMessage : null,
      latitude,
      longitude,
      accuracy,
    },
  };
}

function formatSafetyAlertRpcError(error: RpcErrorLike, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "PGRST202" || /Could not find the function/i.test(error.message ?? "")) {
    return "La función de alertas SOS aún no está disponible en Supabase (PGRST202). Ejecuta la migración 202612070001_safety_alerts_and_realtime.sql en el SQL Editor.";
  }
  const message = (error.message ?? "").trim();
  return message || fallback;
}

export function mapSafetyAlertRow(row: SafetyAlertRow): SafetyAlertRecord {
  return {
    id: row.id,
    dependentId: row.dependent_id,
    alertType: row.alert_type === "HELP_REQUEST" ? "HELP_REQUEST" : "SOS",
    status:
      row.status === "ACKNOWLEDGED" || row.status === "RESOLVED"
        ? row.status
        : "ACTIVE",
    message: row.message ?? null,
    latitude: typeof row.latitude === "number" ? row.latitude : null,
    longitude: typeof row.longitude === "number" ? row.longitude : null,
    accuracy: typeof row.accuracy === "number" ? row.accuracy : null,
    acknowledgedBy: row.acknowledged_by ?? null,
    acknowledgedAt: row.acknowledged_at ?? null,
    resolvedBy: row.resolved_by ?? null,
    resolvedAt: row.resolved_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function sortSafetyAlerts(alerts: SafetyAlertRecord[]): SafetyAlertRecord[] {
  const priority: Record<SafetyAlertStatus, number> = {
    ACTIVE: 0,
    ACKNOWLEDGED: 1,
    RESOLVED: 2,
  };
  return [...alerts].sort((left, right) => {
    const statusDiff = priority[left.status] - priority[right.status];
    if (statusDiff !== 0) return statusDiff;
    return right.createdAt.localeCompare(left.createdAt);
  });
}

export async function triggerSafetyAlertForSession(
  supabase: SafetyAlertSupabaseClient,
  input: SafetyAlertTriggerInput = {}
): Promise<{
  data: {
    alertId: string;
    dependentId: string;
    alertType: SafetyAlertType;
    status: SafetyAlertStatus;
    createdAt: string;
    deduplicated: boolean;
  } | null;
  error: string | null;
}> {
  const validation = validateSafetyAlertInput(input);
  if (!validation.valid) {
    return { data: null, error: validation.error };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user?.id) {
    return {
      data: null,
      error: "Debes iniciar sesión para enviar una alerta SOS.",
    };
  }

  const { normalized } = validation;
  const { data, error } = await supabase.rpc("trigger_safety_alert", {
    p_alert_type: normalized.alertType,
    p_message: normalized.message,
    p_latitude: normalized.latitude,
    p_longitude: normalized.longitude,
    p_accuracy: normalized.accuracy,
  });

  if (error || !data || typeof data !== "object") {
    return {
      data: null,
      error: formatSafetyAlertRpcError(
        error,
        "No se pudo enviar la alerta SOS. Inténtalo nuevamente."
      ),
    };
  }

  const payload = data as {
    alert_id: string;
    dependent_id: string;
    alert_type?: SafetyAlertType;
    status?: SafetyAlertStatus;
    created_at: string;
    deduplicated?: boolean;
  };

  return {
    data: {
      alertId: payload.alert_id,
      dependentId: payload.dependent_id,
      alertType: payload.alert_type === "HELP_REQUEST" ? "HELP_REQUEST" : "SOS",
      status: payload.status ?? "ACTIVE",
      createdAt: payload.created_at,
      deduplicated: Boolean(payload.deduplicated),
    },
    error: null,
  };
}

export async function updateSafetyAlertStatusForSession(
  supabase: SafetyAlertSupabaseClient,
  alertId: string,
  nextStatus: "ACKNOWLEDGED" | "RESOLVED"
): Promise<{
  data: {
    alertId: string;
    dependentId: string;
    status: "ACKNOWLEDGED" | "RESOLVED";
    acknowledgedAt: string | null;
    resolvedAt: string | null;
    updatedAt: string;
  } | null;
  error: string | null;
}> {
  const trimmedId = alertId.trim();
  if (!trimmedId) {
    return { data: null, error: "Identificador de alerta inválido." };
  }
  if (nextStatus !== "ACKNOWLEDGED" && nextStatus !== "RESOLVED") {
    return { data: null, error: "El estado solicitado no es válido." };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user?.id) {
    return {
      data: null,
      error: "Debes iniciar sesión para actualizar la alerta.",
    };
  }

  const { data, error } = await supabase.rpc("update_safety_alert_status", {
    p_alert_id: trimmedId,
    p_next_status: nextStatus,
  });

  if (error || !data || typeof data !== "object") {
    return {
      data: null,
      error: formatSafetyAlertRpcError(
        error,
        "No se pudo actualizar el estado de la alerta."
      ),
    };
  }

  const payload = data as {
    alert_id: string;
    dependent_id: string;
    status: "ACKNOWLEDGED" | "RESOLVED";
    acknowledged_at?: string | null;
    resolved_at?: string | null;
    updated_at: string;
  };

  return {
    data: {
      alertId: payload.alert_id,
      dependentId: payload.dependent_id,
      status: payload.status,
      acknowledgedAt: payload.acknowledged_at ?? null,
      resolvedAt: payload.resolved_at ?? null,
      updatedAt: payload.updated_at,
    },
    error: null,
  };
}

export async function loadSafetyAlertsForSession(
  supabase: SafetyAlertSupabaseClient,
  options: { dependentId?: string; limit?: number } = {}
): Promise<{ data: SafetyAlertRecord[] | null; error: string | null }> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user?.id) {
    return {
      data: null,
      error: "Debes iniciar sesión para consultar alertas.",
    };
  }

  let query = supabase
    .from("safety_alerts")
    .select(SAFETY_ALERT_COLUMNS);

  if (options.dependentId) {
    query = query.eq("dependent_id", options.dependentId);
  }

  query = query.order("created_at", { ascending: false });

  const limitCount = options.limit ?? 15;
  const response =
    typeof query.limit === "function"
      ? await query.limit(limitCount)
      : await query;

  if (response.error) {
    return {
      data: null,
      error: formatSafetyAlertRpcError(
        response.error,
        "No se pudieron cargar las alertas de seguridad."
      ),
    };
  }

  const rows = ((response.data ?? []) as SafetyAlertRow[]).slice(0, limitCount);
  return {
    data: sortSafetyAlerts(rows.map(mapSafetyAlertRow)),
    error: null,
  };
}
