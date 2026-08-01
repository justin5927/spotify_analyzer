export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      artists: {
        Row: {
          artist_id: string
          fetched_at: string
          genres: string[]
          image_url: string | null
          name: string
          popularity: number | null
        }
        Insert: {
          artist_id: string
          fetched_at?: string
          genres?: string[]
          image_url?: string | null
          name: string
          popularity?: number | null
        }
        Update: {
          artist_id?: string
          fetched_at?: string
          genres?: string[]
          image_url?: string | null
          name?: string
          popularity?: number | null
        }
        Relationships: []
      }
      import_jobs: {
        Row: {
          created_at: string
          cursor_offset: number
          error: string | null
          filename: string
          id: string
          inserted_rows: number
          processed_rows: number
          skipped_rows: number
          status: string
          storage_path: string
          total_rows: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          cursor_offset?: number
          error?: string | null
          filename: string
          id?: string
          inserted_rows?: number
          processed_rows?: number
          skipped_rows?: number
          status?: string
          storage_path: string
          total_rows?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          cursor_offset?: number
          error?: string | null
          filename?: string
          id?: string
          inserted_rows?: number
          processed_rows?: number
          skipped_rows?: number
          status?: string
          storage_path?: string
          total_rows?: number
          updated_at?: string
        }
        Relationships: []
      }
      plays: {
        Row: {
          album_name: string | null
          artist_name: string | null
          created_at: string
          id: number
          ms_played: number | null
          played_at: string
          source: string
          sources: string[]
          track_id: string
          track_name: string | null
        }
        Insert: {
          album_name?: string | null
          artist_name?: string | null
          created_at?: string
          id?: number
          ms_played?: number | null
          played_at: string
          source: string
          sources?: string[]
          track_id: string
          track_name?: string | null
        }
        Update: {
          album_name?: string | null
          artist_name?: string | null
          created_at?: string
          id?: number
          ms_played?: number | null
          played_at?: string
          source?: string
          sources?: string[]
          track_id?: string
          track_name?: string | null
        }
        Relationships: []
      }
      poll_state: {
        Row: {
          id: boolean
          last_after_cursor: number | null
          last_error: string | null
          last_run_at: string | null
          last_status: string | null
          last_success_at: string | null
          plays_added: number
          updated_at: string
        }
        Insert: {
          id?: boolean
          last_after_cursor?: number | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_success_at?: string | null
          plays_added?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          last_after_cursor?: number | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_success_at?: string | null
          plays_added?: number
          updated_at?: string
        }
        Relationships: []
      }
      spotify_auth: {
        Row: {
          access_token_enc: string
          created_at: string
          display_name: string | null
          email: string | null
          expires_at: string
          id: boolean
          product: string | null
          refresh_token_enc: string
          scope: string | null
          spotify_user_id: string | null
          updated_at: string
        }
        Insert: {
          access_token_enc: string
          created_at?: string
          display_name?: string | null
          email?: string | null
          expires_at: string
          id?: boolean
          product?: string | null
          refresh_token_enc: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
        }
        Update: {
          access_token_enc?: string
          created_at?: string
          display_name?: string | null
          email?: string | null
          expires_at?: string
          id?: boolean
          product?: string | null
          refresh_token_enc?: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      track_enrichment: {
        Row: {
          apple_genre_names: string[]
          apple_song_id: string | null
          apple_status: string
          attempts: number
          created_at: string
          isrc: string
          last_error: string | null
          song_key: string | null
          tempo: number | null
          tempo_source: string | null
          tempo_status: string
          time_signature: string | null
          updated_at: string
        }
        Insert: {
          apple_genre_names?: string[]
          apple_song_id?: string | null
          apple_status?: string
          attempts?: number
          created_at?: string
          isrc: string
          last_error?: string | null
          song_key?: string | null
          tempo?: number | null
          tempo_source?: string | null
          tempo_status?: string
          time_signature?: string | null
          updated_at?: string
        }
        Update: {
          apple_genre_names?: string[]
          apple_song_id?: string | null
          apple_status?: string
          attempts?: number
          created_at?: string
          isrc?: string
          last_error?: string | null
          song_key?: string | null
          tempo?: number | null
          tempo_source?: string | null
          tempo_status?: string
          time_signature?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      tracks: {
        Row: {
          album_image_url: string | null
          album_name: string | null
          artist_id: string | null
          artist_name: string | null
          created_at: string
          duration_ms: number | null
          isrc: string | null
          metadata_attempts: number
          metadata_status: string
          name: string
          spotify_uri: string | null
          track_id: string
          updated_at: string
        }
        Insert: {
          album_image_url?: string | null
          album_name?: string | null
          artist_id?: string | null
          artist_name?: string | null
          created_at?: string
          duration_ms?: number | null
          isrc?: string | null
          metadata_attempts?: number
          metadata_status?: string
          name: string
          spotify_uri?: string | null
          track_id: string
          updated_at?: string
        }
        Update: {
          album_image_url?: string | null
          album_name?: string | null
          artist_id?: string | null
          artist_name?: string | null
          created_at?: string
          duration_ms?: number | null
          isrc?: string | null
          metadata_attempts?: number
          metadata_status?: string
          name?: string
          spotify_uri?: string | null
          track_id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
