import type { UserRole } from "@/types";

export type Database = {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          auth_user_id?: string | null;
          created_by_responsible_id?: string | null;
          link_code_hash?: string | null;
          link_code_expires_at?: string | null;
          role: UserRole | null;
          is_suspended?: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          auth_user_id?: string | null;
          created_by_responsible_id?: string | null;
          role?: UserRole | null;
          is_suspended?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          auth_user_id?: string | null;
          created_by_responsible_id?: string | null;
          role?: UserRole | null;
          is_suspended?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tutor_profiles: {
        Row: { user_id: string; specialties: string[]; hourly_rate: number | null; is_verified: boolean; background_check_status?: string };
        Insert: { user_id: string; specialties?: string[]; hourly_rate?: number | null; is_verified?: boolean; background_check_status?: string };
        Update: { user_id?: string; specialties?: string[]; hourly_rate?: number | null; is_verified?: boolean; background_check_status?: string };
        Relationships: [];
      };
      student_profiles: {
        Row: {
          user_id: string;
          education_level: string | null;
          goals: string | null;
          parent_id: string | null;
          full_name: string | null;
          preferred_name: string | null;
          birth_date: string | null;
          city: string | null;
          contact_phone: string | null;
          blood_type: string | null;
          allergies: string | null;
          medications: string | null;
          medical_conditions: string | null;
          support_needs: string | null;
          emergency_notes: string | null;
          profile_status: "INCOMPLETE" | "PENDING" | "ACTIVE";
          confirmed_at?: string | null;
          confirmed_by?: string | null;
        };
        Insert: {
          user_id: string;
          education_level?: string | null;
          goals?: string | null;
          parent_id?: string | null;
          full_name?: string | null;
          preferred_name?: string | null;
          birth_date?: string | null;
          city?: string | null;
          contact_phone?: string | null;
          blood_type?: string | null;
          allergies?: string | null;
          medications?: string | null;
          medical_conditions?: string | null;
          support_needs?: string | null;
          emergency_notes?: string | null;
          profile_status?: "INCOMPLETE" | "PENDING" | "ACTIVE";
        };
        Update: {
          user_id?: string;
          education_level?: string | null;
          goals?: string | null;
          parent_id?: string | null;
          full_name?: string | null;
          preferred_name?: string | null;
          birth_date?: string | null;
          city?: string | null;
          contact_phone?: string | null;
          blood_type?: string | null;
          allergies?: string | null;
          medications?: string | null;
          medical_conditions?: string | null;
          support_needs?: string | null;
          emergency_notes?: string | null;
          profile_status?: "INCOMPLETE" | "PENDING" | "ACTIVE";
        };
        Relationships: [];
      };
      assisted_profiles: {
        Row: {
          user_id: string;
          full_name: string | null;
          preferred_name: string | null;
          birth_date: string | null;
          city: string | null;
          contact_phone: string | null;
          blood_type: string | null;
          allergies: string | null;
          medications: string | null;
          medical_conditions: string | null;
          support_needs: string | null;
          emergency_notes: string | null;
          communication_preferences: string[];
          accessibility_needs: string[];
          mobility_needs: string[];
          orientation_notes: string | null;
          profile_status: "INCOMPLETE" | "PENDING" | "ACTIVE";
          confirmed_at?: string | null;
          confirmed_by?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          full_name?: string | null;
          preferred_name?: string | null;
          birth_date?: string | null;
          city?: string | null;
          contact_phone?: string | null;
          blood_type?: string | null;
          allergies?: string | null;
          medications?: string | null;
          medical_conditions?: string | null;
          support_needs?: string | null;
          emergency_notes?: string | null;
          communication_preferences?: string[];
          accessibility_needs?: string[];
          mobility_needs?: string[];
          orientation_notes?: string | null;
          profile_status?: "INCOMPLETE" | "PENDING" | "ACTIVE";
        };
        Update: {
          user_id?: string;
          full_name?: string | null;
          preferred_name?: string | null;
          birth_date?: string | null;
          city?: string | null;
          contact_phone?: string | null;
          blood_type?: string | null;
          allergies?: string | null;
          medications?: string | null;
          medical_conditions?: string | null;
          support_needs?: string | null;
          emergency_notes?: string | null;
          communication_preferences?: string[];
          accessibility_needs?: string[];
          mobility_needs?: string[];
          orientation_notes?: string | null;
          profile_status?: "INCOMPLETE" | "PENDING" | "ACTIVE";
        };
        Relationships: [];
      };
      parent_profiles: {
        Row: { user_id: string; relationship: string | null };
        Insert: { user_id: string; relationship?: string | null };
        Update: { user_id?: string; relationship?: string | null };
        Relationships: [];
      };
      guardian_relationships: {
        Row: {
          id: string;
          responsible_id: string;
          dependent_id: string;
          relationship: string;
          status: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED";
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          responsible_id: string;
          dependent_id: string;
          relationship: string;
          status?: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED";
          created_by: string;
        };
        Update: {
          relationship?: string;
          status?: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED";
        };
        Relationships: [];
      };
      safety_alerts: {
        Row: {
          id: string;
          dependent_id: string;
          alert_type: "SOS" | "HELP_REQUEST";
          status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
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
        Insert: {
          id?: string;
          dependent_id: string;
          alert_type?: "SOS" | "HELP_REQUEST";
          status?: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
          message?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          accuracy?: number | null;
        };
        Update: {
          status?: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
          message?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          accuracy?: number | null;
          acknowledged_by?: string | null;
          acknowledged_at?: string | null;
          resolved_by?: string | null;
          resolved_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      trigger_safety_alert: {
        Args: {
          p_alert_type?: string;
          p_message?: string | null;
          p_latitude?: number | null;
          p_longitude?: number | null;
          p_accuracy?: number | null;
        };
        Returns: {
          alert_id: string;
          dependent_id: string;
          alert_type: "SOS" | "HELP_REQUEST";
          status: "ACTIVE";
          created_at: string;
          deduplicated?: boolean;
        };
      };
      update_safety_alert_status: {
        Args: {
          p_alert_id: string;
          p_next_status: "ACKNOWLEDGED" | "RESOLVED";
        };
        Returns: {
          alert_id: string;
          dependent_id: string;
          status: "ACKNOWLEDGED" | "RESOLVED";
          acknowledged_by: string | null;
          acknowledged_at: string | null;
          resolved_by: string | null;
          resolved_at: string | null;
          updated_at: string;
        };
      };
      create_dependent_profile: {
        Args: {
          p_dependent_role: string;
          p_full_name: string;
          p_relationship: string;
          p_preferred_name?: string | null;
          p_birth_date?: string | null;
          p_city?: string | null;
          p_contact_phone?: string | null;
          p_blood_type?: string | null;
          p_allergies?: string | null;
          p_medications?: string | null;
          p_medical_conditions?: string | null;
          p_support_needs?: string | null;
          p_emergency_notes?: string | null;
          p_education_level?: string | null;
          p_communication_preferences?: string[];
          p_accessibility_needs?: string[];
          p_mobility_needs?: string[];
          p_orientation_notes?: string | null;
        };
        Returns: {
          dependent_id: string;
          relationship_id: string;
          role: string;
          status: string;
        };
      };
      update_dependent_profile: {
        Args: {
          p_dependent_id: string;
          p_full_name: string;
          p_relationship: string;
          p_preferred_name?: string | null;
          p_birth_date?: string | null;
          p_city?: string | null;
          p_contact_phone?: string | null;
          p_blood_type?: string | null;
          p_allergies?: string | null;
          p_medications?: string | null;
          p_medical_conditions?: string | null;
          p_support_needs?: string | null;
          p_emergency_notes?: string | null;
          p_education_level?: string | null;
          p_communication_preferences?: string[];
          p_accessibility_needs?: string[];
          p_mobility_needs?: string[];
          p_orientation_notes?: string | null;
        };
        Returns: {
          dependent_id: string;
          relationship_id: string;
          role: string;
          status: string;
        };
      };
      generate_dependent_link_code: {
        Args: { p_ttl_minutes?: number };
        Returns: { code: string; expires_at: string };
      };
      redeem_dependent_link_code: {
        Args: { p_link_code: string; p_relationship: string };
        Returns: {
          dependent_id: string;
          relationship_id: string;
          role: string;
          status: string;
          profile_status: string;
        };
      };
      confirm_dependent_profile: {
        Args: { p_dependent_id: string };
        Returns: {
          dependent_id: string;
          relationship_id: string;
          role: string;
          status: string;
          profile_status: string;
          confirmed_at: string;
        };
      };
    };
    Enums: { user_role: UserRole };
    CompositeTypes: Record<string, never>;
  };
};
