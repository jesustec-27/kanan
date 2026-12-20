// This file was auto-generated. Do not edit.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      administrador: {
        Row: {
          user_id: string
        }
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: []
      }
      aviso: {
        Row: {
          alertas: Json | null
          cenotes: Json | null
          confianza: string | null
          coordenadasUtm: Json | null
          createdAt: string
          descripcion: string | null
          diasPlazo: number | null
          entorno: Json | null
          estado: string | null
          expediente: string
          fechaLimite: string
          fechaLimiteAproximada: boolean | null
          fechaPublicacion: string
          fuente: string | null
          impacto: Json | null
          lat: number | null
          lng: number | null
          localidad: string | null
          modalidad: string | null
          municipio: string
          nombreProyecto: string | null
          pagina: number
          pdfUrl: string
          promovente: string | null
          superficieM2: number | null
          tablajes: string[] | null
          terreno: Json | null
          terrenoCeldas: Json | null
          textoOriginal: string | null
          tipoProyecto: string | null
          updatedAt: string
        }
        Insert: {
          alertas?: Json | null
          cenotes?: Json | null
          confianza?: string | null
          coordenadasUtm?: Json | null
          createdAt?: string
          descripcion?: string | null
          diasPlazo?: number | null
          entorno?: Json | null
          estado?: string | null
          expediente: string
          fechaLimite: string
          fechaLimiteAproximada?: boolean | null
          fechaPublicacion: string
          fuente?: string | null
          impacto?: Json | null
          lat?: number | null
          lng?: number | null
          localidad?: string | null
          modalidad?: string | null
          municipio: string
          nombreProyecto?: string | null
          pagina: number
          pdfUrl: string
          promovente?: string | null
          superficieM2?: number | null
          tablajes?: string[] | null
          terreno?: Json | null
          terrenoCeldas?: Json | null
          textoOriginal?: string | null
          tipoProyecto?: string | null
          updatedAt?: string
        }
        Update: {
          alertas?: Json | null
          cenotes?: Json | null
          confianza?: string | null
          coordenadasUtm?: Json | null
          createdAt?: string
          descripcion?: string | null
          diasPlazo?: number | null
          entorno?: Json | null
          estado?: string | null
          expediente?: string
          fechaLimite?: string
          fechaLimiteAproximada?: boolean | null
          fechaPublicacion?: string
          fuente?: string | null
          impacto?: Json | null
          lat?: number | null
          lng?: number | null
          localidad?: string | null
          modalidad?: string | null
          municipio?: string
          nombreProyecto?: string | null
          pagina?: number
          pdfUrl?: string
          promovente?: string | null
          superficieM2?: number | null
          tablajes?: string[] | null
          terreno?: Json | null
          terrenoCeldas?: Json | null
          textoOriginal?: string | null
          tipoProyecto?: string | null
          updatedAt?: string
        }
        Relationships: []
      }
      suscripcion_push: {
        Row: {
          auth: string
          createdAt: string
          endpoint: string
          municipio: string
          p256dh: string
        }
        Insert: {
          auth: string
          createdAt?: string
          endpoint: string
          municipio: string
          p256dh: string
        }
        Update: {
          auth?: string
          createdAt?: string
          endpoint?: string
          municipio?: string
          p256dh?: string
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

type DatabaseWithoutInternals = Omit<Database, "__InternalAmplify">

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
