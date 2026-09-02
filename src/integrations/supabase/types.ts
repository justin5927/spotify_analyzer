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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      artist_images: {
        Row: {
          apple_artist_id: string | null
          attempts: number
          created_at: string
          image_url: string | null
          last_error: string | null
          name: string
          name_key: string
          status: string
          updated_at: string
        }
        Insert: {
          apple_artist_id?: string | null
          attempts?: number
          created_at?: string
          image_url?: string | null
          last_error?: string | null
          name: string
          name_key: string
          status?: string
          updated_at?: string
        }
        Update: {
          apple_artist_id?: string | null
          attempts?: number
          created_at?: string
          image_url?: string | null
          last_error?: string | null
          name?: string
          name_key?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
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
      email_subscribers: {
        Row: {
          created_at: string
          email: string
          id: string
          source: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          source?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      feature_requests: {
        Row: {
          created_at: string
          description: string | null
          id: string
          kind: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      feedback_submissions: {
        Row: {
          created_at: string
          description: string | null
          id: string
          kind: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          kind?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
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
          user_id: string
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
          user_id: string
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
          user_id?: string
        }
        Relationships: []
      }
      legacy_claim: {
        Row: {
          claimed_by: string | null
          spotify_user_id: string
        }
        Insert: {
          claimed_by?: string | null
          spotify_user_id: string
        }
        Update: {
          claimed_by?: string | null
          spotify_user_id?: string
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
          user_id: string | null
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
          user_id?: string | null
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
          user_id?: string | null
        }
        Relationships: []
      }
      poll_state: {
        Row: {
          last_after_cursor: number | null
          last_error: string | null
          last_run_at: string | null
          last_status: string | null
          last_success_at: string | null
          plays_added: number
          updated_at: string
          user_id: string
        }
        Insert: {
          last_after_cursor?: number | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_success_at?: string | null
          plays_added?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          last_after_cursor?: number | null
          last_error?: string | null
          last_run_at?: string | null
          last_status?: string | null
          last_success_at?: string | null
          plays_added?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          image_url: string | null
          product: string | null
          spotify_user_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          image_url?: string | null
          product?: string | null
          spotify_user_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          image_url?: string | null
          product?: string | null
          spotify_user_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      roadmap_items: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          is_visible: boolean
          sort_order: number
          tag: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          is_visible?: boolean
          sort_order?: number
          tag?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          is_visible?: boolean
          sort_order?: number
          tag?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      spotify_auth: {
        Row: {
          access_token_enc: string
          client_id: string | null
          created_at: string
          display_name: string | null
          email: string | null
          expires_at: string
          product: string | null
          refresh_token_enc: string
          scope: string | null
          spotify_user_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token_enc: string
          client_id?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          expires_at: string
          product?: string | null
          refresh_token_enc: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token_enc?: string
          client_id?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          expires_at?: string
          product?: string | null
          refresh_token_enc?: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      track_enrichment: {
        Row: {
          analysis_attempts: number
          analysis_source: string | null
          analysis_status: string
          apple_genre_names: string[]
          apple_song_id: string | null
          apple_status: string
          attempts: number
          created_at: string
          danceability: number | null
          energy: number | null
          isrc: string
          last_error: string | null
          loudness: number | null
          song_key: string | null
          spectral_centroid: number | null
          tempo: number | null
          tempo_confidence: number | null
          tempo_source: string | null
          tempo_status: string
          time_signature: string | null
          updated_at: string
        }
        Insert: {
          analysis_attempts?: number
          analysis_source?: string | null
          analysis_status?: string
          apple_genre_names?: string[]
          apple_song_id?: string | null
          apple_status?: string
          attempts?: number
          created_at?: string
          danceability?: number | null
          energy?: number | null
          isrc: string
          last_error?: string | null
          loudness?: number | null
          song_key?: string | null
          spectral_centroid?: number | null
          tempo?: number | null
          tempo_confidence?: number | null
          tempo_source?: string | null
          tempo_status?: string
          time_signature?: string | null
          updated_at?: string
        }
        Update: {
          analysis_attempts?: number
          analysis_source?: string | null
          analysis_status?: string
          apple_genre_names?: string[]
          apple_song_id?: string | null
          apple_status?: string
          attempts?: number
          created_at?: string
          danceability?: number | null
          energy?: number | null
          isrc?: string
          last_error?: string | null
          loudness?: number | null
          song_key?: string | null
          spectral_centroid?: number | null
          tempo?: number | null
          tempo_confidence?: number | null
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
          preview_status: string
          preview_url: string | null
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
          preview_status?: string
          preview_url?: string | null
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
          preview_status?: string
          preview_url?: string | null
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
      artists_needing_artwork: {
        Args: { p_limit?: number }
        Returns: {
          name: string
          name_key: string
        }[]
      }
      ingest_plays: {
        Args: { p_rows: Json; p_user_id: string }
        Returns: {
          inserted: number
          merged: number
        }[]
      }
      library_feature_bounds: {
        Args: never
        Returns: {
          max_danceability: number
          max_energy: number
          max_tempo: number
          measured: number
        }[]
      }
      match_focused_tracks: {
        Args: {
          p_brightness_max?: number
          p_brightness_min?: number
          p_dance_max: number
          p_dance_min: number
          p_energy_max: number
          p_energy_min: number
          p_key?: string
          p_limit?: number
          p_loudness_max?: number
          p_loudness_min?: number
          p_seed_track_id?: string
          p_tempo_max: number
          p_tempo_min: number
        }
        Returns: {
          album_image: string
          artist_name: string
          brightness: number
          danceability: number
          energy: number
          loudness: number
          name: string
          plays: number
          song_key: string
          tempo: number
          total: number
          track_id: string
          uri: string
        }[]
      }
      normalize_song_key: { Args: { p_key: string }; Returns: string }
      search_library_tracks: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          album_image: string
          artist_name: string
          brightness: number
          danceability: number
          energy: number
          loudness: number
          name: string
          plays: number
          song_key: string
          tempo: number
          track_id: string
          uri: string
        }[]
      }
      stats_artist_detail: {
        Args: { p_from: string; p_name: string; p_to: string }
        Returns: Json
      }
      stats_audio_coverage: {
        Args: never
        Returns: {
          analyzed: number
          no_source: number
          previews: number
          queued_from_preview: number
          tempo_known: number
          tempo_queued: number
          total: number
        }[]
      }
      stats_coverage: {
        Args: never
        Returns: {
          earliest: string
          import_plays: number
          latest: string
          live_plays: number
          total_plays: number
        }[]
      }
      stats_dashboard_bundle: {
        Args: { p_bucket: string; p_from: string; p_to: string; p_tz: string }
        Returns: Json
      }
      stats_day_hour_heatmap: {
        Args: { p_from: string; p_to: string; p_tz?: string }
        Returns: {
          dow: number
          hour: number
          plays: number
        }[]
      }
      stats_energy_by_hour: {
        Args: { p_from: string; p_to: string; p_tz?: string }
        Returns: {
          avg_energy: number
          avg_tempo: number
          hour: number
          plays: number
        }[]
      }
      stats_explore_bundle: {
        Args: {
          p_bucket?: string
          p_from: string
          p_metric?: string
          p_to: string
          p_tz?: string
        }
        Returns: Json
      }
      stats_feature_breakdown: {
        Args: {
          p_from: string
          p_group?: string
          p_limit?: number
          p_metric?: string
          p_to: string
          p_tz?: string
        }
        Returns: {
          avg_value: number
          label: string
          measured: number
          median_value: number
          plays: number
          tracks: number
        }[]
      }
      stats_feature_by_dow: {
        Args: { p_from: string; p_to: string; p_tz?: string }
        Returns: {
          avg_energy: number
          avg_tempo: number
          dow: number
          plays: number
        }[]
      }
      stats_feature_by_genre: {
        Args: {
          p_from: string
          p_limit?: number
          p_metric?: string
          p_to: string
        }
        Returns: {
          avg_value: number
          genre: string
          median: number
          p25: number
          p75: number
          plays: number
          tracks: number
        }[]
      }
      stats_feature_coverage: {
        Args: { p_from: string; p_to: string }
        Returns: {
          plays_with_energy: number
          plays_with_tempo: number
          total_plays: number
          total_tracks: number
          with_energy: number
          with_key: number
          with_tempo: number
        }[]
      }
      stats_feature_scatter: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          artist_name: string
          danceability: number
          energy: number
          genre: string
          name: string
          plays: number
          tempo: number
          track_id: string
        }[]
      }
      stats_feature_timeline: {
        Args: { p_bucket?: string; p_from: string; p_to: string }
        Returns: {
          avg_danceability: number
          avg_energy: number
          avg_tempo: number
          bucket: string
          plays: number
        }[]
      }
      stats_genre_tempo_matrix: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          bucket: number
          genre: string
          plays: number
        }[]
      }
      stats_hour_histogram: {
        Args: { p_from: string; p_to: string; p_tz?: string }
        Returns: {
          hour: number
          ms_played: number
          plays: number
        }[]
      }
      stats_key_distribution: {
        Args: { p_from: string; p_to: string }
        Returns: {
          plays: number
          song_key: string
          tracks: number
        }[]
      }
      stats_overview: {
        Args: { p_from: string; p_to: string }
        Returns: {
          first_play: string
          last_play: string
          total_ms: number
          total_plays: number
          unique_artists: number
          unique_tracks: number
        }[]
      }
      stats_pipeline: {
        Args: never
        Returns: {
          enrichment_pending: number
          enrichment_resolved: number
          enrichment_total: number
          metadata_pending: number
          tempo_pending: number
          tempo_resolved: number
          tempo_unavailable: number
          total_tracks: number
          tracks_with_isrc: number
        }[]
      }
      stats_tempo_distribution: {
        Args: { p_from: string; p_to: string }
        Returns: {
          bucket: number
          plays: number
          tracks: number
        }[]
      }
      stats_timeline: {
        Args: { p_bucket?: string; p_from: string; p_to: string }
        Returns: {
          bucket: string
          ms_played: number
          plays: number
        }[]
      }
      stats_top_artists: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          artist_id: string
          artist_name: string
          image_url: string
          ms_played: number
          plays: number
          tracks: number
        }[]
      }
      stats_top_genres: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          genre: string
          ms_played: number
          plays: number
          source: string
        }[]
      }
      stats_top_tracks: {
        Args: { p_from: string; p_limit?: number; p_to: string }
        Returns: {
          album_image_url: string
          artist_name: string
          energy: number
          ms_played: number
          name: string
          plays: number
          song_key: string
          tempo: number
          track_id: string
        }[]
      }
      stats_track_detail: {
        Args: { p_track_id: string }
        Returns: {
          album_image_url: string
          album_name: string
          analysis_source: string
          apple_genres: string[]
          apple_status: string
          artist_id: string
          artist_name: string
          danceability: number
          duration_ms: number
          energy: number
          first_play: string
          genres: string[]
          isrc: string
          last_play: string
          loudness: number
          name: string
          song_key: string
          sources: string[]
          spectral_centroid: number
          tempo: number
          tempo_confidence: number
          tempo_source: string
          tempo_status: string
          time_signature: string
          total_ms: number
          total_plays: number
          track_id: string
        }[]
      }
      stats_track_timeline: {
        Args: { p_bucket?: string; p_track_id: string }
        Returns: {
          bucket: string
          plays: number
        }[]
      }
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
