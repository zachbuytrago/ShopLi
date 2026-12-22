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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          id: string
          name: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          store_id: string
        }
        Update: {
          id?: string
          name?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_tab_entries: {
        Row: {
          amount: number
          created_at: string
          customer_id: string
          id: string
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          recorded_by: string | null
          sale_id: string | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          customer_id: string
          id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          recorded_by?: string | null
          sale_id?: string | null
          store_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          customer_id?: string
          id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          recorded_by?: string | null
          sale_id?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_tab_entries_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_tab_entries_store_id_customer_id_fkey"
            columns: ["store_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["store_id", "id"]
          },
          {
            foreignKeyName: "customer_tab_entries_store_id_sale_id_fkey"
            columns: ["store_id", "sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["store_id", "id"]
          },
        ]
      }
      customers: {
        Row: {
          created_at: string
          credit_balance: number
          id: string
          name: string
          notes: string | null
          phone: string | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_balance?: number
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          store_id: string
        }
        Update: {
          created_at?: string
          credit_balance?: number
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback: {
        Row: {
          created_at: string
          id: string
          message: string | null
          rating: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message?: string | null
          rating: number
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string | null
          rating?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      price_history: {
        Row: {
          changed_by: string | null
          created_at: string
          id: string
          new_price: number
          old_price: number
          price_type: string
          product_id: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_price: number
          old_price: number
          price_type: string
          product_id: string
          store_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          id?: string
          new_price?: number
          old_price?: number
          price_type?: string
          product_id?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_history_store_id_product_id_fkey"
            columns: ["store_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["store_id", "id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string | null
          category_id: string | null
          cost_price: number
          created_at: string
          description: string | null
          id: string
          image_path: string | null
          is_archived: boolean
          is_deleted: boolean
          low_stock_flag: boolean
          low_stock_level: number
          modified_at: string
          name: string
          pack_cost: number | null
          pieces_per_pack: number | null
          selling_price: number
          stock: number
          store_id: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          category_id?: string | null
          cost_price?: number
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_archived?: boolean
          is_deleted?: boolean
          low_stock_flag?: boolean
          low_stock_level?: number
          modified_at?: string
          name: string
          pack_cost?: number | null
          pieces_per_pack?: number | null
          selling_price?: number
          stock?: number
          store_id: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          barcode?: string | null
          category_id?: string | null
          cost_price?: number
          created_at?: string
          description?: string | null
          id?: string
          image_path?: string | null
          is_archived?: boolean
          is_deleted?: boolean
          low_stock_flag?: boolean
          low_stock_level?: number
          modified_at?: string
          name?: string
          pack_cost?: number | null
          pieces_per_pack?: number | null
          selling_price?: number
          stock?: number
          store_id?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_store_id_category_id_fkey"
            columns: ["store_id", "category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["store_id", "id"]
          },
          {
            foreignKeyName: "products_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      sale_items: {
        Row: {
          id: string
          line_total: number
          product_id: string
          product_name: string
          quantity: number
          sale_id: string
          store_id: string
          unit_cost: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          line_total: number
          product_id: string
          product_name: string
          quantity: number
          sale_id: string
          store_id: string
          unit_cost: number
          unit_price: number
        }
        Update: {
          id?: string
          line_total?: number
          product_id?: string
          product_name?: string
          quantity?: number
          sale_id?: string
          store_id?: string
          unit_cost?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_store_id_product_id_fkey"
            columns: ["store_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["store_id", "id"]
          },
        ]
      }
      sales: {
        Row: {
          amount_tendered: number
          cashier_id: string | null
          change_due: number
          client_ref: string | null
          created_at: string
          customer_id: string | null
          discount: number
          id: string
          payment_method: Database["public"]["Enums"]["payment_method"]
          receipt_no: number
          stock_counted: boolean
          store_id: string
          subtotal: number
          tax: number
          total: number
          uploaded_at: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount_tendered?: number
          cashier_id?: string | null
          change_due?: number
          client_ref?: string | null
          created_at?: string
          customer_id?: string | null
          discount?: number
          id?: string
          payment_method: Database["public"]["Enums"]["payment_method"]
          receipt_no: number
          stock_counted?: boolean
          store_id: string
          subtotal: number
          tax?: number
          total: number
          uploaded_at?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_tendered?: number
          cashier_id?: string | null
          change_due?: number
          client_ref?: string | null
          created_at?: string
          customer_id?: string | null
          discount?: number
          id?: string
          payment_method?: Database["public"]["Enums"]["payment_method"]
          receipt_no?: number
          stock_counted?: boolean
          store_id?: string
          subtotal?: number
          tax?: number
          total?: number
          uploaded_at?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_cashier_id_fkey"
            columns: ["cashier_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_store_id_customer_id_fkey"
            columns: ["store_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["store_id", "id"]
          },
          {
            foreignKeyName: "sales_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_history: {
        Row: {
          change_amount: number
          changed_by: string | null
          created_at: string
          id: string
          product_id: string
          reason: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          change_amount: number
          changed_by?: string | null
          created_at?: string
          id?: string
          product_id: string
          reason: string
          store_id: string
        }
        Update: {
          change_amount?: number
          changed_by?: string | null
          created_at?: string
          id?: string
          product_id?: string
          reason?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_history_store_id_product_id_fkey"
            columns: ["store_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["store_id", "id"]
          },
        ]
      }
      store_members: {
        Row: {
          joined_at: string
          role: Database["public"]["Enums"]["member_role"]
          store_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          role?: Database["public"]["Enums"]["member_role"]
          store_id: string
          user_id: string
        }
        Update: {
          joined_at?: string
          role?: Database["public"]["Enums"]["member_role"]
          store_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_members_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          address: string | null
          allow_cashier_utang: boolean
          banner_path: string | null
          count_stock: boolean
          created_at: string
          currency: string
          id: string
          invite_code: string
          logo_path: string | null
          name: string
          next_receipt_no: number
          phone: string | null
          receipt_footer: string | null
          tagline: string | null
          tax_rate: number
          time_zone: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          allow_cashier_utang?: boolean
          banner_path?: string | null
          count_stock?: boolean
          created_at?: string
          currency?: string
          id?: string
          invite_code: string
          logo_path?: string | null
          name: string
          next_receipt_no?: number
          phone?: string | null
          receipt_footer?: string | null
          tagline?: string | null
          tax_rate?: number
          time_zone?: string
        }
        Update: {
          address?: string | null
          allow_cashier_utang?: boolean
          banner_path?: string | null
          count_stock?: boolean
          created_at?: string
          currency?: string
          id?: string
          invite_code?: string
          logo_path?: string | null
          name?: string
          next_receipt_no?: number
          phone?: string | null
          receipt_footer?: string | null
          tagline?: string | null
          tax_rate?: number
          time_zone?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      checkout: {
        Args: {
          p_amount_tendered?: number
          p_client_ref?: string
          p_customer_id?: string
          p_discount?: number
          p_items: Json
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
          p_sold_at?: string
          p_store_id: string
        }
        Returns: Json
      }
      create_store: {
        Args: { p_name: string; p_tagline?: string }
        Returns: string
      }
      get_invite_code: { Args: { p_store_id: string }; Returns: string }
      join_store: { Args: { p_code: string }; Returns: string }
      record_tab_payment: {
        Args: {
          p_amount: number
          p_customer_id: string
          p_payment_method?: Database["public"]["Enums"]["payment_method"]
        }
        Returns: number
      }
      regenerate_invite_code: { Args: { p_store_id: string }; Returns: string }
      restock: {
        Args: {
          p_pack_cost?: number
          p_product_id: string
          p_quantity: number
          p_unit?: string
        }
        Returns: number
      }
      set_low_stock_flag: {
        Args: { p_flag: boolean; p_product_id: string }
        Returns: undefined
      }
      set_price: {
        Args: {
          p_expected: number
          p_force?: boolean
          p_new: number
          p_price_type?: string
          p_product_id: string
        }
        Returns: Json
      }
      void_sale: { Args: { p_sale_id: string }; Returns: Json }
    }
    Enums: {
      member_role: "owner" | "co_manager" | "cashier"
      payment_method: "cash" | "ewallet" | "card" | "utang"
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
    Enums: {
      member_role: ["owner", "co_manager", "cashier"],
      payment_method: ["cash", "ewallet", "card", "utang"],
    },
  },
} as const
