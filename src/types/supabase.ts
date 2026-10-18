import type { UserRole } from "@/types";

export type Database = {
  public: {
    Tables: {
      users: {
        Row: { id: string; role: UserRole | null; is_suspended?: boolean; created_at: string; updated_at: string };
        Insert: { id: string; role?: UserRole | null; is_suspended?: boolean; created_at?: string; updated_at?: string };
        Update: { id?: string; role?: UserRole | null; is_suspended?: boolean; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      tutor_profiles: {
        Row: { user_id: string; specialties: string[]; hourly_rate: number | null; is_verified: boolean };
        Insert: { user_id: string; specialties?: string[]; hourly_rate?: number | null; is_verified?: boolean };
        Update: { user_id?: string; specialties?: string[]; hourly_rate?: number | null; is_verified?: boolean };
        Relationships: [];
      };
      student_profiles: {
        Row: { user_id: string; education_level: string | null; goals: string | null; parent_id: string | null };
        Insert: { user_id: string; education_level?: string | null; goals?: string | null; parent_id?: string | null };
        Update: { user_id?: string; education_level?: string | null; goals?: string | null; parent_id?: string | null };
        Relationships: [];
      };
      parent_profiles: {
        Row: { user_id: string; relationship: string | null };
        Insert: { user_id: string; relationship?: string | null };
        Update: { user_id?: string; relationship?: string | null };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: { user_role: UserRole };
    CompositeTypes: Record<string, never>;
  };
};
