
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "access_events": {
                  Row: {
                    "id": string,"method": string | null,"occurred_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"method"?: string | null,"occurred_at"?: string,"user_id": string
                  }
                  Update: {
                    "id"?: string,"method"?: string | null,"occurred_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"areas": {
                  Row: {
                    "created_at": string,"description": string | null,"icon": string | null,"name": string,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string | null,"name": string,"slug": string,"sort"?: number
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"icon"?: string | null,"name"?: string,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"assist_usage": {
                  Row: {
                    "count": number,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"user_id": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assist_usage_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assist_usage_events": {
                  Row: {
                    "id": number,"used_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"used_at"?: string,"user_id": string
                  }
                  Update: {
                    "id"?: never,"used_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assist_usage_events_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"at": string,"created_at": string,"data": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"at"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: number
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"at"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: number
                  }
                  Relationships: [
                    
                  ]
                },"availability": {
                  Row: {
                    "created_at": string,"end_time": string,"id": string,"provider_id": string,"start_time": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_time": string,"id"?: string,"provider_id": string,"start_time": string,"weekday": number
                  }
                  Update: {
                    "created_at"?: string,"end_time"?: string,"id"?: string,"provider_id"?: string,"start_time"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "availability_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "availability_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_events": {
                  Row: {
                    "actor_id": string | null,"at": string,"booking_id": string,"created_at": string,"from_status": Database["public"]['Enums']["booking_status"] | null,"id": string,"reason": string | null,"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"at"?: string,"booking_id": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["booking_status"] | null,"id"?: string,"reason"?: string | null,"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"at"?: string,"booking_id"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["booking_status"] | null,"id"?: string,"reason"?: string | null,"to_status"?: Database["public"]['Enums']["booking_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_events_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "booking_events_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"bookings": {
                  Row: {
                    "canceled_reason": string | null,"client_id": string | null,"created_at": string,"currency": string,"household_id": string | null,"id": string,"market_id": string,"neighborhood_id": string | null,"notes": string | null,"occupation_slug": string,"origin": Database["public"]['Enums']["booking_origin"],"period": unknown,"platform_fee_cents": number,"price_cents": number,"proposal_id": string | null,"provider_client_id": string | null,"provider_id": string | null,"request_id": string | null,"service_fee_agreed_at": string | null,"service_fee_covered_by_pro": boolean,"service_fee_offered": boolean,"service_fee_policy_version": string | null,"service_id": string | null,"status": Database["public"]['Enums']["booking_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "canceled_reason"?: string | null,"client_id"?: string | null,"created_at"?: string,"currency"?: string,"household_id"?: string | null,"id"?: string,"market_id"?: string,"neighborhood_id"?: string | null,"notes"?: string | null,"occupation_slug": string,"origin"?: Database["public"]['Enums']["booking_origin"],"period": unknown,"platform_fee_cents"?: number,"price_cents": number,"proposal_id"?: string | null,"provider_client_id"?: string | null,"provider_id"?: string | null,"request_id"?: string | null,"service_fee_agreed_at"?: string | null,"service_fee_covered_by_pro"?: boolean,"service_fee_offered"?: boolean,"service_fee_policy_version"?: string | null,"service_id"?: string | null,"status"?: Database["public"]['Enums']["booking_status"],"updated_at"?: string
                  }
                  Update: {
                    "canceled_reason"?: string | null,"client_id"?: string | null,"created_at"?: string,"currency"?: string,"household_id"?: string | null,"id"?: string,"market_id"?: string,"neighborhood_id"?: string | null,"notes"?: string | null,"occupation_slug"?: string,"origin"?: Database["public"]['Enums']["booking_origin"],"period"?: unknown,"platform_fee_cents"?: number,"price_cents"?: number,"proposal_id"?: string | null,"provider_client_id"?: string | null,"provider_id"?: string | null,"request_id"?: string | null,"service_fee_agreed_at"?: string | null,"service_fee_covered_by_pro"?: boolean,"service_fee_offered"?: boolean,"service_fee_policy_version"?: string | null,"service_id"?: string | null,"status"?: Database["public"]['Enums']["booking_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_neighborhood_id_fkey"
      columns: ["neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "bookings_proposal_id_fkey"
      columns: ["proposal_id"]
isOneToOne: false
      referencedRelation: "proposals"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_provider_client_id_fkey"
      columns: ["provider_client_id"]
isOneToOne: false
      referencedRelation: "provider_clients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"care_recipients": {
                  Row: {
                    "adult_declared_at": string | null,"birth_year": number | null,"created_at": string,"emergency_contact": string | null,"first_name": string,"household_id": string,"id": string,"preferences": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adult_declared_at"?: string | null,"birth_year"?: number | null,"created_at"?: string,"emergency_contact"?: string | null,"first_name": string,"household_id": string,"id"?: string,"preferences"?: string | null
                  }
                  Update: {
                    "adult_declared_at"?: string | null,"birth_year"?: number | null,"created_at"?: string,"emergency_contact"?: string | null,"first_name"?: string,"household_id"?: string,"id"?: string,"preferences"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "care_recipients_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"checkins": {
                  Row: {
                    "at": string,"created_at": string,"id": string,"kind": string,"lat": number | null,"lng": number | null,"provider_id": string | null,"shift_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"created_at"?: string,"id"?: string,"kind": string,"lat"?: number | null,"lng"?: number | null,"provider_id"?: string | null,"shift_id": string
                  }
                  Update: {
                    "at"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"lat"?: number | null,"lng"?: number | null,"provider_id"?: string | null,"shift_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkins_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "checkins_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "checkins_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "checkins_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"consent_proof_links": {
                  Row: {
                    "proof_owner": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "proof_owner": string,"user_id": string
                  }
                  Update: {
                    "proof_owner"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"consent_proofs": {
                  Row: {
                    "at": string,"granted": boolean,"id": string,"proof_owner": string,"purpose": Database["public"]['Enums']["consent_purpose"],"retain_until": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at": string,"granted": boolean,"id"?: string,"proof_owner": string,"purpose": Database["public"]['Enums']["consent_purpose"],"retain_until": string,"version": string
                  }
                  Update: {
                    "at"?: string,"granted"?: boolean,"id"?: string,"proof_owner"?: string,"purpose"?: Database["public"]['Enums']["consent_purpose"],"retain_until"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"consents": {
                  Row: {
                    "at": string,"created_at": string,"granted": boolean,"id": string,"purpose": Database["public"]['Enums']["consent_purpose"],"user_id": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"created_at"?: string,"granted": boolean,"id"?: string,"purpose": Database["public"]['Enums']["consent_purpose"],"user_id"?: string,"version": string
                  }
                  Update: {
                    "at"?: string,"created_at"?: string,"granted"?: boolean,"id"?: string,"purpose"?: Database["public"]['Enums']["consent_purpose"],"user_id"?: string,"version"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consents_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"content_reports": {
                  Row: {
                    "created_at": string,"details": string | null,"id": string,"reason": string,"reporter_id": string | null,"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"status": string,"target_id": string,"target_type": string,"target_user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason": string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id": string,"target_type": string,"target_user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id"?: string,"target_type"?: string,"target_user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_target_user_id_fkey"
      columns: ["target_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"customer_payment_profiles": {
                  Row: {
                    "asaas_customer_id": string,"created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_customer_id": string,"created_at"?: string,"user_id": string
                  }
                  Update: {
                    "asaas_customer_id"?: string,"created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_payment_profiles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_reports": {
                  Row: {
                    "activities": string | null,"created_at": string,"id": string,"meals": string | null,"mood": string | null,"notes": string | null,"provider_id": string | null,"shift_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activities"?: string | null,"created_at"?: string,"id"?: string,"meals"?: string | null,"mood"?: string | null,"notes"?: string | null,"provider_id"?: string | null,"shift_id": string
                  }
                  Update: {
                    "activities"?: string | null,"created_at"?: string,"id"?: string,"meals"?: string | null,"mood"?: string | null,"notes"?: string | null,"provider_id"?: string | null,"shift_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_reports_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "daily_reports_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "daily_reports_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_reports_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: true
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"data_requests": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"id": string,"kind": Database["public"]['Enums']["data_request_kind"],"result_path": string | null,"status": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["data_request_kind"],"result_path"?: string | null,"status"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["data_request_kind"],"result_path"?: string | null,"status"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_requests_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"neighborhood_id": string | null,"notes": string | null,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"neighborhood_id"?: string | null,"notes"?: string | null,"owner_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"neighborhood_id"?: string | null,"notes"?: string | null,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "households_neighborhood_id_fkey"
      columns: ["neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "households_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"markets": {
                  Row: {
                    "city": string,"country": string,"created_at": string,"currency": string,"id": string,"locale": string,"minor_unit": number,"status": string,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city": string,"country": string,"created_at"?: string,"currency": string,"id": string,"locale": string,"minor_unit": number,"status"?: string,"timezone": string
                  }
                  Update: {
                    "city"?: string,"country"?: string,"created_at"?: string,"currency"?: string,"id"?: string,"locale"?: string,"minor_unit"?: number,"status"?: string,"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"neighborhoods": {
                  Row: {
                    "city": string,"created_at": string,"id": string,"latitude": number | null,"longitude": number | null,"name": string,"slug": string,"zone": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string,"created_at"?: string,"id"?: string,"latitude"?: number | null,"longitude"?: number | null,"name": string,"slug": string,"zone"?: string | null
                  }
                  Update: {
                    "city"?: string,"created_at"?: string,"id"?: string,"latitude"?: number | null,"longitude"?: number | null,"name"?: string,"slug"?: string,"zone"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "attempts": number,"channel": Database["public"]['Enums']["notification_channel"],"claimed_at": string | null,"created_at": string,"email": string | null,"error": string | null,"id": string,"next_channels": (Database["public"]['Enums']["notification_channel"])[],"opened_at": string | null,"params": NonNullable<Json>,"phone": string | null,"route": string | null,"scheduled_for": string,"sent_at": string | null,"status": Database["public"]['Enums']["notification_status"],"template": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": Database["public"]['Enums']["notification_channel"],"claimed_at"?: string | null,"created_at"?: string,"email"?: string | null,"error"?: string | null,"id"?: string,"next_channels"?: (Database["public"]['Enums']["notification_channel"])[],"opened_at"?: string | null,"params"?: NonNullable<Json>,"phone"?: string | null,"route"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"template": string,"user_id"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"channel"?: Database["public"]['Enums']["notification_channel"],"claimed_at"?: string | null,"created_at"?: string,"email"?: string | null,"error"?: string | null,"id"?: string,"next_channels"?: (Database["public"]['Enums']["notification_channel"])[],"opened_at"?: string | null,"params"?: NonNullable<Json>,"phone"?: string | null,"route"?: string | null,"scheduled_for"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["notification_status"],"template"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"occupation_policies": {
                  Row: {
                    "audience_minors": boolean,"background_check": boolean,"billing": Database["public"]['Enums']["billing_model"],"confidence": string,"created_at": string,"labor_lock": boolean,"legal_basis": string,"locations": (Database["public"]['Enums']["service_location"])[],"notes": string,"occupation_slug": string,"price_units": (Database["public"]['Enums']["price_unit"])[],"provider_type": Database["public"]['Enums']["provider_kind"],"rating_ranking": boolean,"registry_name": string,"regulated": boolean,"regulator_body": string,"sources": (string)[],"verification": (Database["public"]['Enums']["verification_step"])[]
                  }
                  ComputedFields: never
                  Insert: {
                    "audience_minors"?: boolean,"background_check"?: boolean,"billing"?: Database["public"]['Enums']["billing_model"],"confidence"?: string,"created_at"?: string,"labor_lock"?: boolean,"legal_basis"?: string,"locations"?: (Database["public"]['Enums']["service_location"])[],"notes"?: string,"occupation_slug": string,"price_units"?: (Database["public"]['Enums']["price_unit"])[],"provider_type"?: Database["public"]['Enums']["provider_kind"],"rating_ranking"?: boolean,"registry_name"?: string,"regulated"?: boolean,"regulator_body"?: string,"sources"?: (string)[],"verification"?: (Database["public"]['Enums']["verification_step"])[]
                  }
                  Update: {
                    "audience_minors"?: boolean,"background_check"?: boolean,"billing"?: Database["public"]['Enums']["billing_model"],"confidence"?: string,"created_at"?: string,"labor_lock"?: boolean,"legal_basis"?: string,"locations"?: (Database["public"]['Enums']["service_location"])[],"notes"?: string,"occupation_slug"?: string,"price_units"?: (Database["public"]['Enums']["price_unit"])[],"provider_type"?: Database["public"]['Enums']["provider_kind"],"rating_ranking"?: boolean,"registry_name"?: string,"regulated"?: boolean,"regulator_body"?: string,"sources"?: (string)[],"verification"?: (Database["public"]['Enums']["verification_step"])[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "occupation_policies_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: true
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    }
                  ]
                },"occupations": {
                  Row: {
                    "area_slug": string,"created_at": string,"is_active": boolean,"merged_into": string | null,"name": string,"slug": string,"synonyms": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "area_slug": string,"created_at"?: string,"is_active"?: boolean,"merged_into"?: string | null,"name": string,"slug": string,"synonyms"?: (string)[]
                  }
                  Update: {
                    "area_slug"?: string,"created_at"?: string,"is_active"?: boolean,"merged_into"?: string | null,"name"?: string,"slug"?: string,"synonyms"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "occupations_area_slug_fkey"
      columns: ["area_slug"]
isOneToOne: false
      referencedRelation: "areas"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "occupations_merged_into_fkey"
      columns: ["merged_into"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    }
                  ]
                },"payment_events": {
                  Row: {
                    "asaas_event_id": string,"created_at": string,"event_type": string,"id": string,"payload": Json | null,"payment_id": string | null,"processed_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_event_id": string,"created_at"?: string,"event_type": string,"id"?: string,"payload"?: Json | null,"payment_id"?: string | null,"processed_at"?: string | null
                  }
                  Update: {
                    "asaas_event_id"?: string,"created_at"?: string,"event_type"?: string,"id"?: string,"payload"?: Json | null,"payment_id"?: string | null,"processed_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_events_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "admin_payments_attention"
      referencedColumns: ["payment_id"]
    },{
      foreignKeyName: "payment_events_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_cents": number,"asaas_payment_id": string | null,"booking_id": string | null,"created_at": string,"currency": string,"due_date": string | null,"escrow": boolean,"expected_credit_on": string | null,"id": string,"invoice_url": string | null,"market_id": string,"method": Database["public"]['Enums']["payment_method"],"payer_id": string | null,"pix_payload": string | null,"pix_qr_code": string | null,"platform_fee_cents": number,"provider": string,"provider_id": string | null,"provider_ref": string | null,"quote_id": string | null,"raw": Json | null,"received_at": string | null,"service_split_review_required": boolean,"status": Database["public"]['Enums']["payment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"asaas_payment_id"?: string | null,"booking_id"?: string | null,"created_at"?: string,"currency"?: string,"due_date"?: string | null,"escrow"?: boolean,"expected_credit_on"?: string | null,"id"?: string,"invoice_url"?: string | null,"market_id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"payer_id"?: string | null,"pix_payload"?: string | null,"pix_qr_code"?: string | null,"platform_fee_cents"?: number,"provider"?: string,"provider_id"?: string | null,"provider_ref"?: never,"quote_id"?: string | null,"raw"?: Json | null,"received_at"?: string | null,"service_split_review_required"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"asaas_payment_id"?: string | null,"booking_id"?: string | null,"created_at"?: string,"currency"?: string,"due_date"?: string | null,"escrow"?: boolean,"expected_credit_on"?: string | null,"id"?: string,"invoice_url"?: string | null,"market_id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"payer_id"?: string | null,"pix_payload"?: string | null,"pix_qr_code"?: string | null,"platform_fee_cents"?: number,"provider"?: string,"provider_id"?: string | null,"provider_ref"?: never,"quote_id"?: string | null,"raw"?: Json | null,"received_at"?: string | null,"service_split_review_required"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_payer_id_fkey"
      columns: ["payer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_quote_id_fkey"
      columns: ["quote_id"]
isOneToOne: false
      referencedRelation: "quotes"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_settings": {
                  Row: {
                    "created_at": string,"internal": boolean,"key": string,"updated_at": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"internal"?: boolean,"key": string,"updated_at"?: string,"value": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"internal"?: boolean,"key"?: string,"updated_at"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"product_events": {
                  Row: {
                    "day": string | null,"event": string,"id": string,"occurred_at": string,"props": NonNullable<Json>,"subject_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "day"?: never,"event": string,"id"?: string,"occurred_at"?: string,"props"?: NonNullable<Json>,"subject_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "day"?: never,"event"?: string,"id"?: string,"occurred_at"?: string,"props"?: NonNullable<Json>,"subject_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "city": string | null,"created_at": string,"deleted_at": string | null,"full_name": string | null,"id": string,"phone": string | null,"role": Database["public"]['Enums']["user_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"full_name"?: string | null,"id": string,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"]
                  }
                  Update: {
                    "city"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"full_name"?: string | null,"id"?: string,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"]
                  }
                  Relationships: [
                    
                  ]
                },"proposals": {
                  Row: {
                    "available_from": string | null,"created_at": string,"currency": string,"id": string,"market_id": string,"message": string | null,"price_cents": number,"provider_id": string,"request_id": string,"service_fee_offered": boolean,"service_fee_policy_version": string | null,"status": Database["public"]['Enums']["proposal_status"],"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "available_from"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"market_id"?: string,"message"?: string | null,"price_cents": number,"provider_id"?: string,"request_id": string,"service_fee_offered"?: boolean,"service_fee_policy_version"?: string | null,"status"?: Database["public"]['Enums']["proposal_status"],"valid_until"?: string | null
                  }
                  Update: {
                    "available_from"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"market_id"?: string,"message"?: string | null,"price_cents"?: number,"provider_id"?: string,"request_id"?: string,"service_fee_offered"?: boolean,"service_fee_policy_version"?: string | null,"status"?: Database["public"]['Enums']["proposal_status"],"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "proposals_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "proposals_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "proposals_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "proposals_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "proposals_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_clients": {
                  Row: {
                    "client_id": string | null,"cpf_cnpj": string | null,"created_at": string,"email": string | null,"id": string,"name": string,"notes": string | null,"origin": Database["public"]['Enums']["booking_origin"],"phone": string | null,"provider_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string | null,"cpf_cnpj"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"origin"?: Database["public"]['Enums']["booking_origin"],"phone"?: string | null,"provider_id": string
                  }
                  Update: {
                    "client_id"?: string | null,"cpf_cnpj"?: string | null,"created_at"?: string,"email"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"origin"?: Database["public"]['Enums']["booking_origin"],"phone"?: string | null,"provider_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_clients_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_clients_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_clients_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_clients_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_documents": {
                  Row: {
                    "created_at": string,"deletion_requested_at": string | null,"expires_at": string | null,"id": string,"part": string | null,"provider_id": string,"rejection_reason": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["document_status"],"step": Database["public"]['Enums']["verification_step"],"storage_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"deletion_requested_at"?: string | null,"expires_at"?: string | null,"id"?: string,"part"?: string | null,"provider_id": string,"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"step": Database["public"]['Enums']["verification_step"],"storage_path"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"deletion_requested_at"?: string | null,"expires_at"?: string | null,"id"?: string,"part"?: string | null,"provider_id"?: string,"rejection_reason"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"step"?: Database["public"]['Enums']["verification_step"],"storage_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_documents_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_documents_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_documents_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_documents_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_neighborhoods": {
                  Row: {
                    "created_at": string,"neighborhood_id": string,"provider_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"neighborhood_id": string,"provider_id": string
                  }
                  Update: {
                    "created_at"?: string,"neighborhood_id"?: string,"provider_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_neighborhoods_neighborhood_id_fkey"
      columns: ["neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_neighborhoods_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_neighborhoods_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_neighborhoods_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_occupations": {
                  Row: {
                    "approved": boolean,"created_at": string,"is_primary": boolean,"occupation_slug": string,"provider_id": string,"registry_number": string | null,"registry_status": Database["public"]['Enums']["registry_status"],"registry_uf": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved"?: boolean,"created_at"?: string,"is_primary"?: boolean,"occupation_slug": string,"provider_id": string,"registry_number"?: string | null,"registry_status"?: Database["public"]['Enums']["registry_status"],"registry_uf"?: string | null
                  }
                  Update: {
                    "approved"?: boolean,"created_at"?: string,"is_primary"?: boolean,"occupation_slug"?: string,"provider_id"?: string,"registry_number"?: string | null,"registry_status"?: Database["public"]['Enums']["registry_status"],"registry_uf"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_occupations_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "provider_occupations_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_occupations_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_occupations_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_payment_accounts": {
                  Row: {
                    "api_key_secret_id": string | null,"asaas_account_id": string | null,"asaas_wallet_id": string | null,"cpf_hash": string | null,"created_at": string,"provider_id": string,"status": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "api_key_secret_id"?: string | null,"asaas_account_id"?: string | null,"asaas_wallet_id"?: string | null,"cpf_hash"?: string | null,"created_at"?: string,"provider_id": string,"status"?: string | null
                  }
                  Update: {
                    "api_key_secret_id"?: string | null,"asaas_account_id"?: string | null,"asaas_wallet_id"?: string | null,"cpf_hash"?: string | null,"created_at"?: string,"provider_id"?: string,"status"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_payment_accounts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_payment_accounts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_payment_accounts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"provider_payouts": {
                  Row: {
                    "amount_cents": number,"created_at": string,"failure_reason": string | null,"fee_cents": number | null,"finished_at": string | null,"id": string,"key_mask": string,"key_type": string,"payment_id": string | null,"provider_id": string | null,"provider_ref": string | null,"request_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"failure_reason"?: string | null,"fee_cents"?: number | null,"finished_at"?: string | null,"id"?: string,"key_mask": string,"key_type": string,"payment_id"?: string | null,"provider_id"?: string | null,"provider_ref"?: string | null,"request_id": string,"status"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"failure_reason"?: string | null,"fee_cents"?: number | null,"finished_at"?: string | null,"id"?: string,"key_mask"?: string,"key_type"?: string,"payment_id"?: string | null,"provider_id"?: string | null,"provider_ref"?: string | null,"request_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_payouts_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "admin_payments_attention"
      referencedColumns: ["payment_id"]
    },{
      foreignKeyName: "provider_payouts_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "provider_payouts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_payouts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "provider_payouts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"providers": {
                  Row: {
                    "accepts_platform_requests": boolean,"approved_at": string | null,"avatar_path": string | null,"base_neighborhood_id": string | null,"bio": string | null,"created_at": string,"display_name": string,"id": string,"market_id": string,"plan": Database["public"]['Enums']["plan_code"],"review_due_at": string | null,"slug": string,"status": Database["public"]['Enums']["provider_status"],"submitted_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepts_platform_requests"?: boolean,"approved_at"?: string | null,"avatar_path"?: string | null,"base_neighborhood_id"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name": string,"id": string,"market_id"?: string,"plan"?: Database["public"]['Enums']["plan_code"],"review_due_at"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["provider_status"],"submitted_at"?: string | null
                  }
                  Update: {
                    "accepts_platform_requests"?: boolean,"approved_at"?: string | null,"avatar_path"?: string | null,"base_neighborhood_id"?: string | null,"bio"?: string | null,"created_at"?: string,"display_name"?: string,"id"?: string,"market_id"?: string,"plan"?: Database["public"]['Enums']["plan_code"],"review_due_at"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["provider_status"],"submitted_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "providers_base_neighborhood_id_fkey"
      columns: ["base_neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "providers_id_fkey"
      columns: ["id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "providers_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    }
                  ]
                },"quotes": {
                  Row: {
                    "client_name": string | null,"client_phone": string | null,"completed_at": string | null,"created_at": string,"currency": string,"id": string,"items": NonNullable<Json>,"market_id": string,"notes": string | null,"provider_client_id": string | null,"provider_id": string,"public_token": string,"status": Database["public"]['Enums']["quote_status"],"title": string,"total_cents": number,"updated_at": string,"valid_until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_name"?: string | null,"client_phone"?: string | null,"completed_at"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"items"?: NonNullable<Json>,"market_id"?: string,"notes"?: string | null,"provider_client_id"?: string | null,"provider_id"?: string,"public_token"?: string,"status"?: Database["public"]['Enums']["quote_status"],"title": string,"total_cents"?: number,"updated_at"?: string,"valid_until"?: string | null
                  }
                  Update: {
                    "client_name"?: string | null,"client_phone"?: string | null,"completed_at"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"items"?: NonNullable<Json>,"market_id"?: string,"notes"?: string | null,"provider_client_id"?: string | null,"provider_id"?: string,"public_token"?: string,"status"?: Database["public"]['Enums']["quote_status"],"title"?: string,"total_cents"?: number,"updated_at"?: string,"valid_until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "quotes_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quotes_provider_client_id_provider_id_fkey"
      columns: ["provider_client_id","provider_id"]
isOneToOne: false
      referencedRelation: "provider_clients"
      referencedColumns: ["id","provider_id"]
    },{
      foreignKeyName: "quotes_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "quotes_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "quotes_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"registration_requirements": {
                  Row: {
                    "country": string,"id": number,"kind": string,"occupation_slug": string | null,"position": number,"required": boolean,"requirement_key": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country": string,"id"?: never,"kind": string,"occupation_slug"?: string | null,"position": number,"required"?: boolean,"requirement_key": string,"role": string
                  }
                  Update: {
                    "country"?: string,"id"?: never,"kind"?: string,"occupation_slug"?: string | null,"position"?: number,"required"?: boolean,"requirement_key"?: string,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registration_requirements_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    }
                  ]
                },"request_media_preferences": {
                  Row: {
                    "account_id": string,"choice": string,"recorded_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"choice": string,"recorded_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"choice"?: string,"recorded_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "request_media_preferences_account_id_fkey"
      columns: ["account_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"request_offers": {
                  Row: {
                    "created_at": string,"duration_minutes": number,"expires_at": string,"id": string,"price_cents": number,"provider_id": string,"request_id": string,"sent_at": string | null,"service_id": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"duration_minutes": number,"expires_at": string,"id"?: string,"price_cents": number,"provider_id": string,"request_id": string,"sent_at"?: string | null,"service_id"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"duration_minutes"?: number,"expires_at"?: string,"id"?: string,"price_cents"?: number,"provider_id"?: string,"request_id"?: string,"sent_at"?: string | null,"service_id"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "request_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "request_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "request_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "request_offers_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "request_offers_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"requests": {
                  Row: {
                    "client_id": string,"created_at": string,"description": string,"expires_at": string,"id": string,"last_renotify_at": string | null,"market_id": string,"neighborhood_id": string,"occupation_slug": string,"preferred_dates": string | null,"status": Database["public"]['Enums']["request_status"],"urgent": boolean,"wanted_day": string | null,"wanted_period": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id"?: string,"created_at"?: string,"description": string,"expires_at"?: string,"id"?: string,"last_renotify_at"?: string | null,"market_id"?: string,"neighborhood_id": string,"occupation_slug": string,"preferred_dates"?: string | null,"status"?: Database["public"]['Enums']["request_status"],"urgent"?: boolean,"wanted_day"?: string | null,"wanted_period"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"description"?: string,"expires_at"?: string,"id"?: string,"last_renotify_at"?: string | null,"market_id"?: string,"neighborhood_id"?: string,"occupation_slug"?: string,"preferred_dates"?: string | null,"status"?: Database["public"]['Enums']["request_status"],"urgent"?: boolean,"wanted_day"?: string | null,"wanted_period"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "requests_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_neighborhood_id_fkey"
      columns: ["neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    }
                  ]
                },"reviews": {
                  Row: {
                    "booking_id": string,"client_id": string | null,"comment": string | null,"created_at": string,"id": string,"provider_id": string | null,"published": boolean,"rating": number
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"client_id"?: string | null,"comment"?: string | null,"created_at"?: string,"id"?: string,"provider_id"?: string | null,"published"?: boolean,"rating": number
                  }
                  Update: {
                    "booking_id"?: string,"client_id"?: string | null,"comment"?: string | null,"created_at"?: string,"id"?: string,"provider_id"?: string | null,"published"?: boolean,"rating"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "reviews_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reviews_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "reviews_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "reviews_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"ride_driver_inbox": {
                  Row: {
                    "driver_id": string,"revision": number
                  }
                  ComputedFields: never
                  Insert: {
                    "driver_id": string,"revision"?: number
                  }
                  Update: {
                    "driver_id"?: string,"revision"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ride_driver_inbox_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ride_drivers": {
                  Row: {
                    "environment": string,"id": string,"online": boolean,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"updated_at": string,"valid_until": string | null,"vehicle": string
                  }
                  ComputedFields: never
                  Insert: {
                    "environment": string,"id": string,"online"?: boolean,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status": string,"updated_at"?: string,"valid_until"?: string | null,"vehicle": string
                  }
                  Update: {
                    "environment"?: string,"id"?: string,"online"?: boolean,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"updated_at"?: string,"valid_until"?: string | null,"vehicle"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ride_legs": {
                  Row: {
                    "destination": string,"driver_cents": number,"driver_id": string | null,"driver_slot": unknown,"duration_minutes": number,"environment": string,"extras_cents": number,"fare_cents": number,"fee_cents": number,"id": string,"next_booking_id": string | null,"origin": string,"payer_id": string,"pickup_at": string,"quote_seq": number | null,"replaces_id": string | null,"revision": number,"ride_id": string,"route_case_id": string | null,"seq": number,"service_endpoint": string | null,"slot": unknown,"source_quote_id": string | null,"status": string,"tariff_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "destination": string,"driver_cents": number,"driver_id"?: string | null,"driver_slot"?: unknown,"duration_minutes": number,"environment": string,"extras_cents"?: number,"fare_cents": number,"fee_cents": number,"id"?: string,"next_booking_id"?: string | null,"origin": string,"payer_id": string,"pickup_at": string,"quote_seq"?: number | null,"replaces_id"?: string | null,"revision"?: number,"ride_id": string,"route_case_id"?: string | null,"seq": number,"service_endpoint"?: string | null,"slot": unknown,"source_quote_id"?: string | null,"status"?: string,"tariff_id": string,"updated_at"?: string
                  }
                  Update: {
                    "destination"?: string,"driver_cents"?: number,"driver_id"?: string | null,"driver_slot"?: unknown,"duration_minutes"?: number,"environment"?: string,"extras_cents"?: number,"fare_cents"?: number,"fee_cents"?: number,"id"?: string,"next_booking_id"?: string | null,"origin"?: string,"payer_id"?: string,"pickup_at"?: string,"quote_seq"?: number | null,"replaces_id"?: string | null,"revision"?: number,"ride_id"?: string,"route_case_id"?: string | null,"seq"?: number,"service_endpoint"?: string | null,"slot"?: unknown,"source_quote_id"?: string | null,"status"?: string,"tariff_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ride_legs_driver_id_fkey"
      columns: ["driver_id"]
isOneToOne: false
      referencedRelation: "ride_drivers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ride_legs_next_booking_id_fkey"
      columns: ["next_booking_id"]
isOneToOne: false
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "ride_legs_next_booking_id_fkey"
      columns: ["next_booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ride_legs_replaces_id_fkey"
      columns: ["replaces_id"]
isOneToOne: true
      referencedRelation: "ride_legs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ride_legs_ride_id_fkey"
      columns: ["ride_id"]
isOneToOne: false
      referencedRelation: "rides"
      referencedColumns: ["id"]
    }
                  ]
                },"rides": {
                  Row: {
                    "booking_id": string | null,"created_at": string,"environment": string,"id": string,"passenger_id": string,"quote_id": string,"scheduled_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"created_at"?: string,"environment": string,"id"?: string,"passenger_id": string,"quote_id": string,"scheduled_at"?: string | null
                  }
                  Update: {
                    "booking_id"?: string | null,"created_at"?: string,"environment"?: string,"id"?: string,"passenger_id"?: string,"quote_id"?: string,"scheduled_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "rides_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "rides_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"service_project_notices": {
                  Row: {
                    "booking_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"created_at"?: string
                  }
                  Update: {
                    "booking_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_project_notices_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "service_project_notices_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"service_project_plans": {
                  Row: {
                    "client_id": string,"revision": number,"steps": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"revision"?: number,"steps": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"revision"?: number,"steps"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_project_plans_client_id_fkey"
      columns: ["client_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string | null,"duration_minutes": number | null,"id": string,"instant_booking": boolean,"occupation_slug": string,"price_max_cents": number | null,"price_min_cents": number,"provider_id": string,"title": string,"unit": Database["public"]['Enums']["price_unit"]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string | null,"duration_minutes"?: number | null,"id"?: string,"instant_booking"?: boolean,"occupation_slug": string,"price_max_cents"?: number | null,"price_min_cents": number,"provider_id": string,"title": string,"unit": Database["public"]['Enums']["price_unit"]
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string | null,"duration_minutes"?: number | null,"id"?: string,"instant_booking"?: boolean,"occupation_slug"?: string,"price_max_cents"?: number | null,"price_min_cents"?: number,"provider_id"?: string,"title"?: string,"unit"?: Database["public"]['Enums']["price_unit"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_provider_id_occupation_slug_fkey"
      columns: ["provider_id","occupation_slug"]
isOneToOne: false
      referencedRelation: "provider_occupations"
      referencedColumns: ["provider_id","occupation_slug"]
    }
                  ]
                },"shift_offers": {
                  Row: {
                    "created_at": string,"offered_at": string,"provider_id": string,"shift_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"offered_at"?: string,"provider_id": string,"shift_id": string,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"offered_at"?: string,"provider_id"?: string,"shift_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "shift_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "shift_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "shift_offers_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shift_offers_shift_id_fkey"
      columns: ["shift_id"]
isOneToOne: false
      referencedRelation: "shifts"
      referencedColumns: ["id"]
    }
                  ]
                },"shifts": {
                  Row: {
                    "care_recipient_id": string | null,"caregiver_payout_cents": number | null,"created_at": string,"household_id": string,"id": string,"notes": string | null,"period": unknown,"provider_id": string | null,"rate_cents": number,"status": Database["public"]['Enums']["shift_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "care_recipient_id"?: string | null,"caregiver_payout_cents"?: number | null,"created_at"?: string,"household_id": string,"id"?: string,"notes"?: string | null,"period": unknown,"provider_id"?: string | null,"rate_cents": number,"status"?: Database["public"]['Enums']["shift_status"]
                  }
                  Update: {
                    "care_recipient_id"?: string | null,"caregiver_payout_cents"?: number | null,"created_at"?: string,"household_id"?: string,"id"?: string,"notes"?: string | null,"period"?: unknown,"provider_id"?: string | null,"rate_cents"?: number,"status"?: Database["public"]['Enums']["shift_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "shifts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shifts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "shifts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "shifts_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "shifts_recipient_in_household"
      columns: ["care_recipient_id","household_id"]
isOneToOne: false
      referencedRelation: "care_recipients"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"subscription_status_history": {
                  Row: {
                    "changed_at": string,"from_status": Database["public"]['Enums']["subscription_status"] | null,"id": number,"provider_id": string,"to_status": Database["public"]['Enums']["subscription_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"from_status"?: Database["public"]['Enums']["subscription_status"] | null,"id"?: never,"provider_id": string,"to_status": Database["public"]['Enums']["subscription_status"]
                  }
                  Update: {
                    "changed_at"?: string,"from_status"?: Database["public"]['Enums']["subscription_status"] | null,"id"?: never,"provider_id"?: string,"to_status"?: Database["public"]['Enums']["subscription_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_status_history_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "subscription_status_history_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "subscription_status_history_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"subscriptions": {
                  Row: {
                    "asaas_subscription_id": string | null,"canceled_at": string | null,"created_at": string,"current_period_end": string | null,"plan": Database["public"]['Enums']["plan_code"],"provider_id": string,"status": Database["public"]['Enums']["subscription_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "asaas_subscription_id"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"plan"?: Database["public"]['Enums']["plan_code"],"provider_id": string,"status": Database["public"]['Enums']["subscription_status"]
                  }
                  Update: {
                    "asaas_subscription_id"?: string | null,"canceled_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"plan"?: Database["public"]['Enums']["plan_code"],"provider_id"?: string,"status"?: Database["public"]['Enums']["subscription_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "subscriptions_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "subscriptions_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"support_tasks": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"payload": NonNullable<Json>,"resolved_at": string | null,"resolved_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"payload"?: NonNullable<Json>,"resolved_at"?: string | null,"resolved_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"payload"?: NonNullable<Json>,"resolved_at"?: string | null,"resolved_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_tasks_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"time_off": {
                  Row: {
                    "created_at": string,"id": string,"period": unknown,"provider_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"period": unknown,"provider_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"period"?: unknown,"provider_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "time_off_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "time_off_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "time_off_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"trial_claims": {
                  Row: {
                    "claimed_at": string,"cpf_hash": string,"provider_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"cpf_hash": string,"provider_id": string
                  }
                  Update: {
                    "claimed_at"?: string,"cpf_hash"?: string,"provider_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string,"origin": string,"ref": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id"?: string,"created_at"?: string,"origin": string,"ref"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string,"origin"?: string,"ref"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "user_blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"user_inbox": {
                  Row: {
                    "revision": number,"topic": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "revision"?: number,"topic": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "revision"?: number,"topic"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_inbox_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"waitlist_entries": {
                  Row: {
                    "created_at": string,"id": string,"neighborhood_id": string,"occupation_key": string | null,"occupation_slug": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"neighborhood_id": string,"occupation_key"?: never,"occupation_slug"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"neighborhood_id"?: string,"occupation_key"?: never,"occupation_slug"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "waitlist_entries_neighborhood_id_fkey"
      columns: ["neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "waitlist_entries_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "waitlist_entries_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "admin_metrics": {
                  Row: {
                    "amount_cents": number | null,"entity": string | null,"last_30_days": number,"last_7_days": number,"month_amount_cents": number | null,"status": string | null,"this_month": number,"this_week": number,"total": number
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"admin_open_disputes": {
                  Row: {
                    "booking_id": string,"client_id": string | null,"client_name": string | null,"disputed_at": string | null,"occupation_slug": string,"origin": Database["public"]['Enums']["booking_origin"],"payment_statuses": (Database["public"]['Enums']["payment_status"])[] | null,"period": unknown,"platform_fee_cents": number,"price_cents": number,"provider_id": string | null,"provider_name": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "bookings_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_occupation_slug_fkey"
      columns: ["occupation_slug"]
isOneToOne: false
      referencedRelation: "occupations"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "bookings_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_payments_attention": {
                  Row: {
                    "action": string,"amount_cents": number,"at": string,"audit_id": number,"booking_id": string | null,"data": NonNullable<Json>,"method": Database["public"]['Enums']["payment_method"],"payment_id": string,"provider_id": string | null,"status": Database["public"]['Enums']["payment_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "admin_open_disputes"
      referencedColumns: ["booking_id"]
    },{
      foreignKeyName: "payments_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "admin_provider_queue_v2"
      referencedColumns: ["provider_id"]
    },{
      foreignKeyName: "payments_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "providers"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_provider_queue": {
                  Row: {
                    "created_at": string,"display_name": string,"documents_accepted": number | null,"documents_rejected": number | null,"documents_submitted": number | null,"full_name": string | null,"occupations": (string)[] | null,"occupations_to_approve": number | null,"phone": string | null,"provider_id": string,"registries_to_review": number | null,"signup_source": string | null,"slug": string,"status": Database["public"]['Enums']["provider_status"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "providers_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"admin_provider_queue_v2": {
                  Row: {
                    "created_at": string,"display_name": string,"documents_accepted": number | null,"documents_rejected": number | null,"documents_submitted": number | null,"full_name": string | null,"missing_steps": Json | null,"occupations": (string)[] | null,"occupations_to_approve": number | null,"phone": string | null,"priority": number | null,"provider_id": string,"registries_to_review": number | null,"review_due_at": string | null,"signup_source": string | null,"situation": string | null,"slug": string,"status": Database["public"]['Enums']["provider_status"],"submitted_at": string | null,"withdrawn": boolean | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "providers_id_fkey"
      columns: ["provider_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"my_devices_export": {
                  Row: {
                    "devices": Json | null,"id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"my_private_records_export": {
                  Row: {
                    "id": string | null,"records": Json | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"my_ride_data_export": {
                  Row: {
                    "id": string | null,"mobility": Json | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "accept_proposal":
{ Args: { "p_period": unknown,"p_proposal": string }; Returns: string
                           },
"accept_request_offer":
{ Args: { "p_arrival_minutes": number,"p_offer": string }; Returns: string
                           },
"accept_service_commission":
{ Args: { "p_occupation": string,"p_version": string }; Returns: string
                           },
"accept_shift_offer":
{ Args: { "p_shift": string }; Returns: Database["public"]['Enums']["shift_status"]
                           },
"ack_ride_alert":
{ Args: { "p_attempt": number,"p_device": string,"p_leg": string }; Returns: undefined
                           },
"ack_ride_driver_notice":
{ Args: { "p_notice": string }; Returns: undefined
                           },
"admin_accept_provider_refund":
{ Args: { "p_cumulative": number,"p_extras": number,"p_order": string,"p_reference": string }; Returns: string
                           },
"admin_advance_ride_rental":
{ Args: { "p_action": string,"p_booking": string,"p_cents"?: number,"p_key": string,"p_licence_checked"?: boolean,"p_note"?: string }; Returns: Json
                           },
"admin_ai_usage":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_cancel_ride_pool_departure":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"admin_cancel_shuttle_departure":
{ Args: { "p_departure": string,"p_key": string,"p_reason": string }; Returns: Json
                           },
"admin_city_interest_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_close_ride_invoice":
{ Args: { "p_account": string,"p_key": string,"p_month": string }; Returns: string
                           },
"admin_close_service_commission":
{ Args: { "p_ends_at": string,"p_occupation": string,"p_version": string }; Returns: undefined
                           },
"admin_confirm_live_ride_cost":
{ Args: { "p_cost_cents": number,"p_leg": string,"p_operation": string,"p_reference": string }; Returns: Json
                           },
"admin_confirm_simulated_ride_cost":
{ Args: { "p_cost_cents": number,"p_leg": string,"p_operation": string,"p_reference": string }; Returns: Json
                           },
"admin_decide_invoice_dispute":
{ Args: { "p_accept": boolean,"p_dispute": string,"p_reason": string }; Returns: string
                           },
"admin_designate_shuttle_driver":
{ Args: { "p_departure": string,"p_driver": string }; Returns: Json
                           },
"admin_driver_waitlist_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_funnel_daily":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "day": string,"event": string,"events": number
            }[]
                           },
"admin_get_payment_raw":
{ Args: { "p_payment": string }; Returns: Json
                           },
"admin_journey_funnel":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "abandons": number,"dropped": number,"finishes": number,"journey": string,"median_seconds": number,"starts": number,"step": string
            }[]
                           },
"admin_liquidity_gates":
{ Args: { "p_occupations"?: (string)[],"p_today"?: string }; Returns: Json
                           },
"admin_list_reports":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_status"?: string }; Returns: {
              "created_at": string,"details": string,"id": string,"open_reports_on_target": number,"reason": string,"reporter_id": string,"resolution_note": string,"resolved_at": string,"status": string,"target_id": string,"target_label": string,"target_text": string,"target_type": string,"target_user_id": string
            }[]
                           },
"admin_log_document_view":
{ Args: { "p_storage_path": string }; Returns: undefined
                           },
"admin_mark_shuttle_departed":
{ Args: { "p_departure": string }; Returns: Json
                           },
"admin_o17_exclude_criterion":
{ Args: { "p_criterion": string,"p_key": string,"p_reason": string }; Returns: Json
                           },
"admin_o17_freeze_criteria":
{ Args: { "p_city": string,"p_country": string,"p_key": string,"p_market": string,"p_reference": string }; Returns: Json
                           },
"admin_o17_prepare_first_window":
{ Args: { "p_capabilities": Json,"p_key": string,"p_market": string,"p_platform": string }; Returns: Json
                           },
"admin_o17_record_acceptance":
{ Args: { "p_git_sha": string,"p_key": string,"p_observed": string,"p_par": string,"p_platform": string,"p_test_ref": string }; Returns: Json
                           },
"admin_o17_record_availability":
{ Args: { "p_authorized_from": string,"p_authorized_until": string,"p_criterion": string,"p_first_real_trip_on": string,"p_key": string,"p_support_hours": string }; Returns: Json
                           },
"admin_o17_record_proof":
{ Args: { "p_criterion": string,"p_document_ref": string,"p_document_sha256": string,"p_environment": string,"p_key": string,"p_proved_on": string,"p_responsible_role": string }; Returns: Json
                           },
"admin_o17_remove_criterion":
{ Args: { "p_criterion": string,"p_key": string }; Returns: Json
                           },
"admin_o17_save_criterion":
{ Args: { "p_city": string,"p_country": string,"p_criterion": string,"p_key": string,"p_market": string,"p_modality": string,"p_par": string,"p_platform": string,"p_subcapability": string }; Returns: Json
                           },
"admin_o17_scoreboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_publish_service_commission":
{ Args: { "p_occupation": string,"p_starts_at": string,"p_terms_url": string,"p_version": string }; Returns: undefined
                           },
"admin_record_issuer_split_return":
{ Args: { "p_cents": number,"p_key": string,"p_order": string,"p_reference": string }; Returns: string
                           },
"admin_record_order_funding_payout":
{ Args: { "p_cents": number,"p_key": string,"p_order": string,"p_reference": string }; Returns: string
                           },
"admin_record_ride_cost_disbursement":
{ Args: { "p_amount_cents": number,"p_leg": string,"p_operation": string,"p_reference": string }; Returns: Json
                           },
"admin_record_ride_transit_interruption":
{ Args: { "p_from": string,"p_id": string,"p_line": string,"p_note": string,"p_reason": string,"p_until": string }; Returns: Json
                           },
"admin_remove_ride_transit_connection":
{ Args: { "p_from_line": string,"p_from_seq": number,"p_to_line": string,"p_to_seq": number }; Returns: boolean
                           },
"admin_resolve_dispute":
{ Args: { "p_booking": string,"p_reason": string,"p_to": Database["public"]['Enums']["booking_status"] }; Returns: Database["public"]['Enums']["booking_status"]
                           },
"admin_resolve_report":
{ Args: { "p_note"?: string,"p_report": string,"p_status": string }; Returns: undefined
                           },
"admin_resolve_ride_av_support":
{ Args: { "p_code": string,"p_trip": string }; Returns: Json
                           },
"admin_resolve_ride_issuer":
{ Args: { "p_amount": number,"p_extras": number,"p_lost": boolean,"p_order": string,"p_reference": string }; Returns: string
                           },
"admin_resolve_ride_voucher_hold":
{ Args: { "p_action": string,"p_key": string,"p_leg": string,"p_reference": string }; Returns: Json
                           },
"admin_review_counts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_review_dependent":
{ Args: { "p_approve": boolean,"p_dependent": string,"p_evidence": string,"p_until": string }; Returns: boolean
                           },
"admin_review_document":
{ Args: { "p_accept": boolean,"p_document": string,"p_reason"?: string }; Returns: Database["public"]['Enums']["document_status"]
                           },
"admin_review_fleet_assignment":
{ Args: { "p_approve": boolean,"p_assignment": string,"p_reference": string }; Returns: boolean
                           },
"admin_review_payment":
{ Args: { "p_payment": string,"p_reason": string }; Returns: boolean
                           },
"admin_revoke_ride_guest_invite":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"admin_ride_activation_decide":
{ Args: { "p_approve": boolean,"p_key": string,"p_note": string,"p_proposal": string }; Returns: Json
                           },
"admin_ride_activation_disable":
{ Args: { "p_domain": string,"p_key": string,"p_reason": string,"p_target": Json }; Returns: Json
                           },
"admin_ride_activation_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_activation_propose":
{ Args: { "p_domain": string,"p_evidence_ref": string,"p_key": string,"p_payload": Json,"p_target": Json,"p_valid_until": string }; Returns: Json
                           },
"admin_ride_activation_withdraw":
{ Args: { "p_key": string,"p_proposal": string }; Returns: Json
                           },
"admin_ride_appeals":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_area_interest":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_av_registry":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_av_rehearse_event":
{ Args: { "p_event_id": string,"p_kind": string,"p_note"?: string,"p_trip": string }; Returns: Json
                           },
"admin_ride_av_trip":
{ Args: { "p_trip": string }; Returns: Json
                           },
"admin_ride_block_tariffs":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_closed_invoices":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_decide_appeal":
{ Args: { "p_evidence": string,"p_id": string,"p_lift": boolean }; Returns: boolean
                           },
"admin_ride_dependents":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_fleet_assignments":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_guest_invites":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_intercity_corridors":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_invoice_collection":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"admin_ride_minor_clearances":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_organizations":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_party_queue":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_pool_registry":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_pool_schedule":
{ Args: { "p_corridor": string }; Returns: Json
                           },
"admin_ride_psp_reviews":
{ Args: { "p_leg": string }; Returns: Json
                           },
"admin_ride_rental_booking":
{ Args: { "p_booking": string }; Returns: Json
                           },
"admin_ride_rentals":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_reserve_policies":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_restrict":
{ Args: { "p_days": number,"p_evidence": string,"p_protocol": string,"p_reason": string,"p_subject": string }; Returns: string
                           },
"admin_ride_safety_cases":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_safety_simulation":
{ Args: { "p_approval_ref": string,"p_key": string,"p_payload": Json,"p_target": Json,"p_until": string }; Returns: Json
                           },
"admin_ride_settlement":
{ Args: { "p_leg": string }; Returns: Json
                           },
"admin_ride_shuttle_line_departures":
{ Args: { "p_line": string }; Returns: Json
                           },
"admin_ride_shuttle_lines":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_support_action":
{ Args: { "p_action": string,"p_code": string,"p_protocol": string }; Returns: string
                           },
"admin_ride_support_queue":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_taxi_moto_registry":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_transit_registry":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_ride_usage":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"admin_save_ride_av_partner":
{ Args: { "p_authorization_ref": string,"p_contract_ref": string,"p_enabled": boolean,"p_id": string,"p_insurance_ref": string,"p_name": string,"p_support_channel": string,"p_technology_partner": string,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_av_zone":
{ Args: { "p_areas": (string)[],"p_conditions": string,"p_enabled": boolean,"p_fare_cents": number,"p_id": string,"p_name": string,"p_open_from": string,"p_open_until": string,"p_partner": string,"p_paused_reason": string }; Returns: Json
                           },
"admin_save_ride_block_tariff":
{ Args: { "p_area": string,"p_block_cents": number,"p_code": string,"p_evidence_ref": string,"p_extra_15min_cents": number,"p_extra_km_cents": number,"p_id": string,"p_included_km": number,"p_minutes": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_intercity_corridor":
{ Args: { "p_authority_ref": string,"p_coverage_ref": string,"p_destination": string,"p_destination_jurisdiction": string,"p_empty_return_cents": number,"p_enabled": boolean,"p_origin": string,"p_origin_jurisdiction": string,"p_return_minutes": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_moto_clearance":
{ Args: { "p_areas": (string)[],"p_driver": string,"p_helmets": number,"p_insurance_ref": string,"p_insurance_until": string,"p_licence_ref": string,"p_roads": (string)[],"p_training_ref": string,"p_valid_until": string,"p_vehicle_ref": string,"p_vehicle_regular": boolean }; Returns: Json
                           },
"admin_save_ride_pool_corridor":
{ Args: { "p_destination": string,"p_enabled": boolean,"p_evidence_ref": string,"p_id": string,"p_label": string,"p_minutes": number,"p_seat_cents": number,"p_seats_total": number,"p_stops": Json,"p_valid_until": string,"p_window_minutes": number }; Returns: Json
                           },
"admin_save_ride_pool_departure":
{ Args: { "p_corridor": string,"p_departs_at": string,"p_id": string }; Returns: Json
                           },
"admin_save_ride_pool_policy":
{ Args: { "p_destination": string,"p_enabled": boolean,"p_evidence_ref": string,"p_extra_seat_bps": number,"p_seats_total": number,"p_share_bps": number,"p_valid_until": string,"p_window_minutes": number }; Returns: Json
                           },
"admin_save_ride_pool_schedule":
{ Args: { "p_corridor": string,"p_departs_local": string,"p_enabled": boolean,"p_evidence_ref": string,"p_seats_total": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_rental_offer":
{ Args: { "p_coverage": string,"p_deposit_cents": number,"p_enabled": boolean,"p_ends_at": string,"p_fuel_rule": string,"p_id": string,"p_min_licence_years": number,"p_partner": string,"p_pickup": string,"p_price_cents": number,"p_return": string,"p_starts_at": string,"p_units": number,"p_vehicle_class": string }; Returns: Json
                           },
"admin_save_ride_rental_partner":
{ Args: { "p_commission_bps": number,"p_contract_ref": string,"p_coverage_ref": string,"p_damage_channel": string,"p_enabled": boolean,"p_id": string,"p_name": string,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_reserve_policy":
{ Args: { "p_area": string,"p_confirm_lead_minutes": number,"p_enabled": boolean,"p_evidence_ref": string,"p_max_shift_minutes": number,"p_min_lead_minutes": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_shuttle_departure":
{ Args: { "p_departs_at": string,"p_id": string,"p_line": string,"p_seats_total": number }; Returns: Json
                           },
"admin_save_ride_shuttle_line":
{ Args: { "p_destination": string,"p_enabled": boolean,"p_evidence_ref": string,"p_id": string,"p_minutes": number,"p_operator_ref": string,"p_origin": string,"p_seat_cents": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_taxi_fare_rule":
{ Args: { "p_area": string,"p_entries": Json,"p_flag_cents": number,"p_id": string,"p_kind": string,"p_km_cents": number,"p_minute_cents": number,"p_reference": string,"p_reviewed_ref": string,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_taxi_permit":
{ Args: { "p_driver": string,"p_municipality": string,"p_permit_ref": string,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_transit_connection":
{ Args: { "p_from_line": string,"p_from_seq": number,"p_note": string,"p_step_free": boolean,"p_to_line": string,"p_to_seq": number,"p_walk_minutes": number }; Returns: Json
                           },
"admin_save_ride_transit_inventory":
{ Args: { "p_area": string,"p_evidence_ref": string,"p_kind": string,"p_operator": string,"p_units": number,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_transit_line":
{ Args: { "p_code": string,"p_enabled": boolean,"p_id": string,"p_kind": string,"p_licence_ref": string,"p_licence_until": string,"p_name": string,"p_operator": string,"p_stops": Json }; Returns: Json
                           },
"admin_save_ride_transit_operator":
{ Args: { "p_contract_ref": string,"p_enabled": boolean,"p_id": string,"p_kinds": (string)[],"p_name": string,"p_valid_until": string }; Returns: Json
                           },
"admin_save_ride_voucher_program":
{ Args: { "p_account": string,"p_areas": (string)[],"p_budget": number,"p_classes": (string)[],"p_enabled": boolean,"p_evidence_ref": string,"p_excess_payer": string,"p_from": string,"p_funding_ref": string,"p_group": string,"p_id": string,"p_label": string,"p_member_limit": number,"p_requires_approval": boolean,"p_ride_value": number,"p_until": string }; Returns: string
                           },
"admin_search_misses":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"admin_seed_ride_position":
{ Args: { "p_driver": string,"p_lat": number,"p_lng": number }; Returns: Json
                           },
"admin_set_market_dispatch":
{ Args: { "p_market": string,"p_max_candidates"?: number,"p_mode": string,"p_offer_seconds"?: number,"p_radius_m"?: number }; Returns: Json
                           },
"admin_set_minor_driver_clearance":
{ Args: { "p_driver": string,"p_evidence": string,"p_until": string }; Returns: boolean
                           },
"admin_set_occupation_approval":
{ Args: { "p_approved": boolean,"p_occupation": string,"p_provider": string,"p_reason"?: string }; Returns: boolean
                           },
"admin_set_provider_status":
{ Args: { "p_provider": string,"p_reason"?: string,"p_status": Database["public"]['Enums']["provider_status"] }; Returns: Database["public"]['Enums']["provider_status"]
                           },
"admin_set_registry_status":
{ Args: { "p_occupation": string,"p_provider": string,"p_reason"?: string,"p_status": Database["public"]['Enums']["registry_status"] }; Returns: Database["public"]['Enums']["registry_status"]
                           },
"admin_set_setting":
{ Args: { "p_key": string,"p_value": Json }; Returns: Json
                           },
"admin_settle_ride_cash_commission":
{ Args: { "p_cents": number,"p_key": string,"p_leg": string,"p_reference": string }; Returns: string
                           },
"admin_shuttle_departures":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_simulate_ride_payment_event":
{ Args: { "p_amount_cents": number,"p_extras_cents"?: number,"p_kind": string,"p_leg": string,"p_operation": string }; Returns: Json
                           },
"admin_switchboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_today":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_verify_ride_account":
{ Args: { "p_account": string,"p_reference": string,"p_until": string }; Returns: boolean
                           },
"admin_void_order_refund":
{ Args: { "p_case": string,"p_reference": string }; Returns: string
                           },
"admin_void_ride_cash_report":
{ Args: { "p_receipt": string,"p_reference": string }; Returns: string
                           },
"admin_waitlist_summary":
{ Args: Record<PropertyKey, never>; Returns: {
              "entries": number,"last_entry_at": string,"neighborhood_id": string,"neighborhood_name": string,"occupation_slug": string
            }[]
                           },
"admin_worker_waitlist_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ai_pilot_available":
{ Args: { "p_feature": string }; Returns: boolean
                           },
"anonymize_user":
{ Args: { "p_user": string }; Returns: undefined
                           },
"available_slots":
{ Args: { "p_day": string,"p_duration_minutes": number,"p_provider": string }; Returns: (unknown)[]
                           },
"background_check_purge_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,
"deletion_requested_at": string | null,
"expires_at": string | null,
"id": string,
"part": string | null,
"provider_id": string,
"rejection_reason": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": Database["public"]['Enums']["document_status"],
"step": Database["public"]['Enums']["verification_step"],
"storage_path": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "provider_documents"
        isOneToOne: false
        isSetofReturn: true
      } },
"become_provider":
{ Args: { "p_display_name": string,"p_occupation": string,"p_registry_number"?: string,"p_registry_uf"?: string,"p_slug": string }; Returns: string
                           },
"begin_ai_pilot_call":
{ Args: { "p_config_version": string,"p_feature": string,"p_model": string,"p_task": string,"p_user": string,"p_user_limit": number }; Returns: string
                           },
"block_provider":
{ Args: { "p_provider": string }; Returns: undefined
                           },
"block_request_author":
{ Args: { "p_request": string }; Returns: undefined
                           },
"book_direct":
{ Args: { "p_neighborhood"?: string,"p_notes"?: string,"p_period": unknown,"p_provider": string,"p_service": string }; Returns: string
                           },
"book_instant":
{ Args: { "p_neighborhood": string,"p_notes"?: string,"p_period": unknown,"p_price_cents": number,"p_provider": string,"p_service": string }; Returns: string
                           },
"booking_address":
{ Args: { "p_booking": string }; Returns: Json
                           },
"call_now":
{ Args: { "p_max_price_cents": number,"p_request": string }; Returns: number
                           },
"call_now_range":
{ Args: { "p_neighborhood": string,"p_occupation": string }; Returns: {
              "price_max_cents": number,"price_min_cents": number
            }[]
                           },
"cancel_shift":
{ Args: { "p_reason"?: string,"p_shift": string }; Returns: Database["public"]['Enums']["shift_status"]
                           },
"cancel_shifts_for_user_deletion":
{ Args: { "p_user": string }; Returns: number
                           },
"cancel_unpaid_accepted_bookings_for_user":
{ Args: { "p_user": string }; Returns: number
                           },
"care_access":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"caregiver_shifts":
{ Args: Record<PropertyKey, never>; Returns: {
              "caregiver_payout_cents": number,"neighborhood_name": string,"notes": string,"offer_status": string,"period": unknown,"recipient_first_name": string,"shift_id": string,"status": Database["public"]['Enums']["shift_status"]
            }[]
                           },
"check_in":
{ Args: { "p_kind": string,"p_lat"?: number,"p_lng"?: number,"p_shift": string }; Returns: string
                           },
"claim_charge":
{ Args: { "p_reference": string }; Returns: string
                           },
"claim_notifications":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"channel": Database["public"]['Enums']["notification_channel"],
"claimed_at": string | null,
"created_at": string,
"email": string | null,
"error": string | null,
"id": string,
"next_channels": (Database["public"]['Enums']["notification_channel"])[],
"opened_at": string | null,
"params": NonNullable<Json>,
"phone": string | null,
"route": string | null,
"scheduled_for": string,
"sent_at": string | null,
"status": Database["public"]['Enums']["notification_status"],
"template": string,
"user_id": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "notifications"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_ride_alerts":
{ Args: Record<PropertyKey, never>; Returns: {
              "attempt": number,"device": string,"leg": string,"token": string,"transport": string
            }[]
                           },
"claim_ride_live_account":
{ Args: { "p_leg": string }; Returns: Json
                           },
"claim_ride_offer_alerts":
{ Args: Record<PropertyKey, never>; Returns: {
              "attempt": number,"device": string,"expires_at": string,"kind": string,"leg": string,"notice": string,"token": string,"transport": string
            }[]
                           },
"claim_ride_sandbox_account":
{ Args: { "p_leg": string }; Returns: Json
                           },
"compute_platform_fee":
{ Args: { "p_booking": string }; Returns: number
                           },
"create_own_booking":
{ Args: { "p_notes"?: string,"p_occupation": string,"p_period": unknown,"p_price_cents": number,"p_provider_client": string }; Returns: string
                           },
"custom_access_token_hook":
{ Args: { "event": Json }; Returns: Json
                           },
"decline_request_offer":
{ Args: { "p_offer": string }; Returns: undefined
                           },
"driver_accept_now":
{ Args: { "p_expires": string,"p_key": string,"p_leg": string }; Returns: Json
                           },
"driver_airport_queue":
{ Args: { "p_accuracy": number,"p_join": boolean,"p_lat": number,"p_lng": number,"p_terminal": string }; Returns: undefined
                           },
"driver_decide_offer":
{ Args: { "p_accept": boolean,"p_expires": string,"p_key": string,"p_leg": string }; Returns: Json
                           },
"driver_decide_shift":
{ Args: { "p_accept": boolean,"p_shift": string }; Returns: string
                           },
"driver_go_offline":
{ Args: { "p_withdraw_consent"?: boolean }; Returns: Json
                           },
"driver_go_online":
{ Args: { "p_accuracy": number,"p_consent"?: boolean,"p_lat": number,"p_lng": number,"p_platform": string }; Returns: Json
                           },
"driver_heartbeat":
{ Args: { "p_accuracy"?: number,"p_at"?: string,"p_heading"?: number,"p_lat"?: number,"p_lng"?: number,"p_speed"?: number }; Returns: Json
                           },
"driver_mode_tasks":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"driver_navigation":
{ Args: { "p_leg": string }; Returns: Json
                           },
"driver_offer_seen":
{ Args: { "p_leg": string,"p_via": string }; Returns: undefined
                           },
"driver_opportunities":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"driver_preferences":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"driver_presence":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"driver_reach_waypoint":
{ Args: { "p_index": number,"p_leg": string }; Returns: number
                           },
"driver_refuse_taxi_route":
{ Args: { "p_key": string,"p_leg": string,"p_note": string,"p_reason": string }; Returns: Json
                           },
"driver_release_reservation":
{ Args: { "p_key": string,"p_leg": string,"p_no_show"?: boolean }; Returns: undefined
                           },
"driver_save_preferences":
{ Args: { "p_arrive_by": string,"p_cost_per_km": number,"p_destination": string }; Returns: undefined
                           },
"driver_shuttle_manifest":
{ Args: { "p_departure": string }; Returns: Json
                           },
"driver_stop_leg":
{ Args: { "p_key": string,"p_leg": string,"p_reason": string,"p_to": string }; Returns: Json
                           },
"driver_waitlist_open":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"drop_ride_device":
{ Args: { "p_device": string,"p_token": string }; Returns: undefined
                           },
"export_ride_municipal":
{ Args: { "p_after": string,"p_from": string,"p_limit": number,"p_until": string }; Returns: Json
                           },
"finish_ai_pilot_call":
{ Args: { "p_cost": number,"p_id": string,"p_input": number,"p_latency": number,"p_outcome": string,"p_output": number }; Returns: undefined
                           },
"forget_device":
{ Args: { "p_id": string,"p_token": string }; Returns: undefined
                           },
"get_provider_page":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_provider_payment_secret":
{ Args: { "p_provider": string }; Returns: string
                           },
"get_quote_by_token":
{ Args: { "p_token": string }; Returns: Json
                           },
"held_charge_terms":
{ Args: { "p_provider": string }; Returns: Json
                           },
"held_money_of_user":
{ Args: { "p_user": string }; Returns: number
                           },
"held_payout_open":
{ Args: { "p_net_cents": number,"p_payment": string,"p_refunded_cents": number }; Returns: Json
                           },
"held_payout_queue":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"instant_options":
{ Args: { "p_day": string,"p_neighborhood": string,"p_occupation": string,"p_period"?: string }; Returns: {
              "avatar_path": string,"display_name": string,"duration_minutes": number,"price_cents": number,"provider_id": string,"rating_avg": number,"rating_count": number,"service_id": string,"slots": (unknown)[],"slug": string,"title": string
            }[]
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_provider_approved":
{ Args: { "p_provider": string }; Returns: boolean
                           },
"join_city_waitlist":
{ Args: { "p_city": string,"p_uf": string }; Returns: Json
                           },
"join_driver_waitlist":
{ Args: { "p_city": string,"p_has_vehicle": boolean,"p_uf": string }; Returns: undefined
                           },
"join_worker_waitlist":
{ Args: { "p_coverage": string,"p_neighborhood": string,"p_occupation": string }; Returns: undefined
                           },
"leave_city_waitlist":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"leave_driver_waitlist":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"leave_worker_waitlist":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"log_event":
{ Args: { "p_action": string,"p_data"?: Json,"p_entity": string,"p_entity_id"?: string }; Returns: number
                           },
"log_search_miss":
{ Args: { "p_term": string }; Returns: undefined
                           },
"mark_background_check_purged":
{ Args: { "p_id": string }; Returns: undefined
                           },
"mark_quote_completed":
{ Args: { "p_done"?: boolean,"p_quote": string }; Returns: string
                           },
"my_blocks":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"label": string,"origin": string,"ref": string
            }[]
                           },
"my_devices":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_driver_waitlist":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_private_records":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_receiving_key":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_request_offers":
{ Args: Record<PropertyKey, never>; Returns: {
              "description": string,"duration_minutes": number,"expires_at": string,"fee_cents": number,"id": string,"neighborhood_name": string,"occupation_slug": string,"price_cents": number,"request_id": string
            }[]
                           },
"my_waitlists_export":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_worker_waitlist":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"notification_devices":
{ Args: { "p_user": string }; Returns: {
              "auth": string,"id": string,"p256dh": string,"token": string,"transport": string
            }[]
                           },
"notification_opened":
{ Args: { "p_id": string }; Returns: boolean
                           },
"offer_shift":
{ Args: { "p_providers": (string)[],"p_shift": string }; Returns: number
                           },
"open_requests_for_me":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"description": string,"expires_at": string,"id": string,"my_proposal_id": string,"my_proposal_status": Database["public"]['Enums']["proposal_status"],"neighborhood_id": string,"neighborhood_name": string,"occupation_slug": string,"preferred_dates": string,"proposal_count": number,"urgent": boolean
            }[]
                           },
"open_support_task":
{ Args: { "p_kind": string,"p_payload": Json }; Returns: string
                           },
"payout_context":
{ Args: { "p_provider": string }; Returns: Json
                           },
"payout_record":
{ Args: { "p_fee_cents": number,"p_payout": string,"p_reason": string,"p_ref": string,"p_status": string }; Returns: Json
                           },
"payout_save_key":
{ Args: { "p_key": string,"p_mask": string,"p_provider": string,"p_type": string }; Returns: undefined
                           },
"payout_start":
{ Args: { "p_balance_cents": number,"p_provider": string,"p_request": string }; Returns: Json
                           },
"provider_verification_plan":
{ Args: { "p_provider"?: string }; Returns: Json
                           },
"publish_service_project_notice":
{ Args: { "p_booking": string,"p_expected_period": unknown,"p_expected_revision": number }; Returns: boolean
                           },
"record_ai_pilot_event":
{ Args: { "p_event": string,"p_id": string }; Returns: undefined
                           },
"record_ride_driver_reward":
{ Args: { "p_campaign": string,"p_cents": number,"p_kind": string,"p_leg": string,"p_operation": string,"p_reference": string }; Returns: undefined
                           },
"record_ride_sandbox_financial_event":
{ Args: { "p_amount_cents": number,"p_extras_cents"?: number,"p_kind": string,"p_leg": string,"p_operation": string }; Returns: Json
                           },
"record_signup_source":
{ Args: { "p_source": string }; Returns: boolean
                           },
"record_verified_live_ride_event":
{ Args: { "p_amount_cents": number,"p_driver_split_cents"?: number,"p_extras_cents"?: number,"p_kind": string,"p_leg": string,"p_operation": string,"p_psp_fee_cents"?: number }; Returns: Json
                           },
"register_city_interest":
{ Args: { "p_city": string,"p_uf": string }; Returns: Json
                           },
"register_device":
{ Args: { "p_enable"?: boolean,"p_keys"?: Json,"p_token": string,"p_transport": string }; Returns: boolean
                           },
"release_charge":
{ Args: { "p_reference": string,"p_token": string }; Returns: undefined
                           },
"renotify_request":
{ Args: { "p_request": string }; Returns: number
                           },
"report_channel_status":
{ Args: { "p_status": Json }; Returns: undefined
                           },
"report_client_error":
{ Args: { "p_message": string,"p_name": string,"p_path": string,"p_release": string,"p_stack": string }; Returns: undefined
                           },
"report_content":
{ Args: { "p_details"?: string,"p_reason": string,"p_target": string,"p_type": string }; Returns: string
                           },
"report_review":
{ Args: { "p_created_at": string,"p_details"?: string,"p_provider": string,"p_reason": string }; Returns: string
                           },
"request_live_status":
{ Args: { "p_request": string }; Returns: Json
                           },
"request_media_study":
{ Args: { "p_choice"?: string }; Returns: Json
                           },
"request_responders":
{ Args: { "p_request": string }; Returns: {
              "approved_at": string,"background_checked_at": string,"first_name": string,"neighborhood": string,"provider_id": string,"rating_avg": number,"rating_count": number,"registry_confirmed": boolean
            }[]
                           },
"reschedule_own_booking":
{ Args: { "p_booking": string,"p_client_confirmed": boolean,"p_expected_period": unknown,"p_period": unknown }; Returns: string
                           },
"resend_quote":
{ Args: { "p_client_name"?: string,"p_client_phone"?: string,"p_items": Json,"p_notes"?: string,"p_provider_client"?: string,"p_quote": string,"p_title": string,"p_valid_until"?: string }; Returns: {
              "client_name": string | null,
"client_phone": string | null,
"completed_at": string | null,
"created_at": string,
"currency": string,
"id": string,
"items": NonNullable<Json>,
"market_id": string,
"notes": string | null,
"provider_client_id": string | null,
"provider_id": string,
"public_token": string,
"status": Database["public"]['Enums']["quote_status"],
"title": string,
"total_cents": number,
"updated_at": string,
"valid_until": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "quotes"
        isOneToOne: true
        isSetofReturn: false
      } },
"respond_quote":
{ Args: { "p_accept": boolean,"p_expected_total_cents"?: number,"p_token": string,"p_version"?: string }; Returns: Database["public"]['Enums']["quote_status"]
                           },
"ride_accept_offer":
{ Args: { "p_key": string,"p_leg": string }; Returns: Json
                           },
"ride_access_options":
{ Args: { "p_departure": string,"p_route": string }; Returns: Json
                           },
"ride_account_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_account_statement":
{ Args: { "p_account": string,"p_month": string }; Returns: Json
                           },
"ride_add_order_component":
{ Args: { "p_cents": number,"p_component": string,"p_key": string,"p_leg": string,"p_method": string }; Returns: string
                           },
"ride_address_reverse_allowed":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ride_admin_external_apps":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_admin_set_external_app":
{ Args: { "p_app": string,"p_enabled": boolean,"p_estimate"?: Json,"p_evidence_ref"?: string,"p_key": string,"p_reason"?: string,"p_valid_until"?: string }; Returns: Json
                           },
"ride_admin_set_external_apps_enabled":
{ Args: { "p_enabled": boolean,"p_evidence_ref"?: string,"p_key": string,"p_reason"?: string,"p_valid_until"?: string }; Returns: Json
                           },
"ride_aftercare":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_amendment_state":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_answer_companion":
{ Args: { "p_accept": boolean,"p_token": string }; Returns: string
                           },
"ride_answer_fare_share":
{ Args: { "p_accept": boolean,"p_invite": string }; Returns: string
                           },
"ride_answer_guest_invite":
{ Args: { "p_accept": boolean,"p_key": string,"p_token": string }; Returns: Json
                           },
"ride_answer_rider_invite":
{ Args: { "p_accept": boolean,"p_key": string,"p_token": string }; Returns: Json
                           },
"ride_appeal":
{ Args: { "p_id": string,"p_reason": string }; Returns: boolean
                           },
"ride_apply_driver":
{ Args: { "p_vehicle": string }; Returns: Json
                           },
"ride_apply_order_benefit":
{ Args: { "p_benefit": string,"p_cents": number,"p_order": string }; Returns: number
                           },
"ride_attach_incident":
{ Args: { "p_content": string,"p_key": string,"p_mime": string,"p_protocol": string }; Returns: string
                           },
"ride_av_confirm":
{ Args: { "p_key": string,"p_no_driver_ack": boolean,"p_trip": string }; Returns: Json
                           },
"ride_av_decline":
{ Args: { "p_key": string,"p_reason": string,"p_trip": string }; Returns: Json
                           },
"ride_av_my_trips":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_av_partner_event":
{ Args: { "p_event_id": string,"p_kind": string,"p_note"?: string,"p_occurred_at": string,"p_partner": string,"p_trip": string }; Returns: Json
                           },
"ride_av_request":
{ Args: { "p_destination": string,"p_key": string,"p_origin": string,"p_pickup_at": string }; Returns: Json
                           },
"ride_av_trip":
{ Args: { "p_trip": string }; Returns: Json
                           },
"ride_av_zones":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_begin_dossier":
{ Args: { "p_model": string,"p_name": string,"p_number": string,"p_plate": string,"p_version": string }; Returns: string
                           },
"ride_block_options":
{ Args: { "p_area": string,"p_at": string }; Returns: Json
                           },
"ride_block_pair":
{ Args: { "p_enable": boolean,"p_leg": string }; Returns: boolean
                           },
"ride_block_state":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_book_rental":
{ Args: { "p_key": string,"p_licence_years": number,"p_offer": string }; Returns: Json
                           },
"ride_book_shuttle_seat":
{ Args: { "p_cents": number,"p_departure": string,"p_key": string,"p_seats": number }; Returns: Json
                           },
"ride_can_transmit":
{ Args: { "p_leg": string }; Returns: boolean
                           },
"ride_cancel_preview":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_cancel_shuttle_seat":
{ Args: { "p_key": string,"p_seat": string }; Returns: Json
                           },
"ride_case_update":
{ Args: { "p_code": string,"p_key": string,"p_protocol": string,"p_reference": string }; Returns: string
                           },
"ride_cash_balance_pix":
{ Args: { "p_order": string }; Returns: number
                           },
"ride_cash_confirm":
{ Args: { "p_agree": boolean,"p_receipt": string }; Returns: string
                           },
"ride_cash_report":
{ Args: { "p_change": number,"p_key": string,"p_order": string,"p_tendered": number }; Returns: string
                           },
"ride_chat_send":
{ Args: { "p_key": string,"p_leg": string,"p_text": string }; Returns: string
                           },
"ride_choose_class":
{ Args: { "p_code": string,"p_departure"?: string,"p_route": string }; Returns: undefined
                           },
"ride_claim_invoice_send":
{ Args: { "p_environment": string,"p_invoice": string }; Returns: boolean
                           },
"ride_claim_order_refund":
{ Args: { "p_case": string,"p_environment": string }; Returns: boolean
                           },
"ride_claim_order_send":
{ Args: { "p_environment": string,"p_order": string }; Returns: boolean
                           },
"ride_claim_route":
{ Args: { "p_route": string }; Returns: Json
                           },
"ride_claim_withdrawal_send":
{ Args: { "p_environment": string,"p_key": string }; Returns: boolean
                           },
"ride_class_menu":
{ Args: { "p_departure": string,"p_needs": Json,"p_route": string }; Returns: Json
                           },
"ride_class_options":
{ Args: { "p_departure"?: string,"p_route": string }; Returns: Json
                           },
"ride_close_observation":
{ Args: { "p_completed": boolean,"p_margin_cents": number,"p_reference": string,"p_support_minutes": number }; Returns: undefined
                           },
"ride_communication":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_companion_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_companion_progress":
{ Args: { "p_owner": string }; Returns: Json
                           },
"ride_complete_route":
{ Args: { "p_destination": Json,"p_origin": Json,"p_route": string }; Returns: Json
                           },
"ride_configure_shift":
{ Args: { "p_area": string,"p_from": string,"p_until": string }; Returns: Json
                           },
"ride_consent":
{ Args: { "p_accept": boolean,"p_quote": string }; Returns: Json
                           },
"ride_contest_rental_damage":
{ Args: { "p_booking": string,"p_key": string,"p_reason": string }; Returns: Json
                           },
"ride_create_family":
{ Args: { "p_key": string,"p_method": string,"p_monthly_limit": number,"p_name": string }; Returns: string
                           },
"ride_create_fleet":
{ Args: { "p_key": string,"p_name": string }; Returns: string
                           },
"ride_create_organization":
{ Args: { "p_key": string,"p_name": string }; Returns: string
                           },
"ride_dashboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_dashboard_before_parties":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_dashboard_before_waves":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_decide_amendment":
{ Args: { "p_accept": boolean,"p_change": string }; Returns: Json
                           },
"ride_decide_dossier":
{ Args: { "p_approve": boolean,"p_dossier": string,"p_driver_until": string,"p_insurance_until": string,"p_reason": string,"p_vehicle_until": string }; Returns: boolean
                           },
"ride_decide_extension":
{ Args: { "p_accept": boolean,"p_extension": string }; Returns: string
                           },
"ride_decide_order_review":
{ Args: { "p_approve": boolean,"p_case": string,"p_reason": string }; Returns: string
                           },
"ride_decide_trip_grant":
{ Args: { "p_approve": boolean,"p_grant": string }; Returns: string
                           },
"ride_decline_offer":
{ Args: { "p_key": string,"p_leg": string }; Returns: Json
                           },
"ride_device":
{ Args: { "p_enable": boolean,"p_token": string,"p_transport": string }; Returns: undefined
                           },
"ride_dispute_invoice_line":
{ Args: { "p_key": string,"p_line": string,"p_reason": string }; Returns: string
                           },
"ride_dossier":
{ Args: { "p_driver"?: string }; Returns: Json
                           },
"ride_dossier_attach":
{ Args: { "p_dossier": string,"p_driver": string,"p_kind": string,"p_path": string }; Returns: string
                           },
"ride_dossier_due":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_dossier_expired_files":
{ Args: Record<PropertyKey, never>; Returns: {
              "path": string
            }[]
                           },
"ride_dossier_file_path":
{ Args: { "p_file": string,"p_leg"?: string }; Returns: string
                           },
"ride_dossier_queue":
{ Args: Record<PropertyKey, never>; Returns: {
              "driver_id": string,"due_on": string,"late": boolean
            }[]
                           },
"ride_dossier_upload_target":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"ride_driver_diary":
{ Args: { "p_cost_cents": number,"p_day": string,"p_empty_meters": number,"p_paid_meters": number }; Returns: boolean
                           },
"ride_driver_statement":
{ Args: { "p_day": string,"p_week"?: boolean }; Returns: Json
                           },
"ride_enroll":
{ Args: { "p_market": string,"p_reference": string,"p_stratum": string }; Returns: string
                           },
"ride_erasure_account_plan":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_estimate_gate":
{ Args: { "p_destination": Json,"p_key": string,"p_origin": Json,"p_user": string }; Returns: Json
                           },
"ride_estimate_options":
{ Args: { "p_destination": string,"p_lat"?: number,"p_lng"?: number,"p_meters": number,"p_minutes": number,"p_origin": string,"p_user": string }; Returns: Json
                           },
"ride_export_before_modes":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_export_before_parties":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_export_before_safety":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_external_direct_handoff":
{ Args: { "p_app": string,"p_key": string }; Returns: Json
                           },
"ride_external_direct_options":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_external_direct_public":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_external_handoff":
{ Args: { "p_app": string,"p_key": string,"p_route_case": string }; Returns: Json
                           },
"ride_external_leg_handoff":
{ Args: { "p_app": string,"p_key": string,"p_leg": string }; Returns: Json
                           },
"ride_external_leg_options":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_external_options":
{ Args: { "p_route_case": string }; Returns: Json
                           },
"ride_find_invoice_payment":
{ Args: { "p_environment": string,"p_invoice": string }; Returns: Json
                           },
"ride_fleet_assign":
{ Args: { "p_beneficiary": string,"p_cession": string,"p_driver": string,"p_from": string,"p_key": string,"p_until": string,"p_vehicle": string }; Returns: string
                           },
"ride_fleet_end_assignment":
{ Args: { "p_assignment": string,"p_key": string }; Returns: boolean
                           },
"ride_fleet_overview":
{ Args: { "p_account": string,"p_month": string }; Returns: Json
                           },
"ride_fleet_save_vehicle":
{ Args: { "p_account": string,"p_category": string,"p_document": string,"p_identifier": string,"p_inspection": string,"p_inspection_until": string,"p_insurance": string,"p_insurance_until": string,"p_vehicle_until": string }; Returns: string
                           },
"ride_forget_place":
{ Args: { "p_id": string }; Returns: undefined
                           },
"ride_geocode_areas":
{ Args: { "p_points": Json }; Returns: Json
                           },
"ride_geocode_gate":
{ Args: { "p_user": string }; Returns: undefined
                           },
"ride_guardian_escalate":
{ Args: { "p_key": string,"p_leg": string }; Returns: string
                           },
"ride_guardian_watch":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_guest_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_guest_price_open":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ride_incident_file":
{ Args: { "p_id": string }; Returns: Json
                           },
"ride_intercity_options":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_invite_companion":
{ Args: { "p_email": string,"p_key": string,"p_minutes": number,"p_notices": (string)[],"p_pays": boolean }; Returns: Json
                           },
"ride_invite_fare_code":
{ Args: { "p_cents": number,"p_code": string,"p_key": string,"p_order": string }; Returns: string
                           },
"ride_invite_fare_share":
{ Args: { "p_cents": number,"p_key": string,"p_order": string,"p_recipient": string }; Returns: string
                           },
"ride_invite_guest":
{ Args: { "p_account": string,"p_cost_center": string,"p_email": string,"p_key": string,"p_legs": Json,"p_minutes": number,"p_program": string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_invite_member":
{ Args: { "p_account": string,"p_email": string,"p_key": string,"p_minutes": number,"p_role": string }; Returns: Json
                           },
"ride_invite_rider":
{ Args: { "p_email": string,"p_instructions": string,"p_key": string,"p_minutes": number,"p_quote": string }; Returns: Json
                           },
"ride_invoice":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"ride_invoice_before_collection":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"ride_invoice_export":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"ride_issue_pin":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_issuer_status":
{ Args: { "p_order": string }; Returns: Json
                           },
"ride_join_account":
{ Args: { "p_accept": boolean,"p_token": string }; Returns: string
                           },
"ride_leg_points":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_live_can_read":
{ Args: { "p_topic": string }; Returns: boolean
                           },
"ride_live_claim_send":
{ Args: { "p_leg": string }; Returns: boolean
                           },
"ride_live_find_charge":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_live_observe_charge":
{ Args: { "p_amount": number,"p_customer": string,"p_fee": number,"p_invoice": string,"p_leg": string,"p_payment": string,"p_payout": number,"p_reason": string,"p_refunded": number,"p_reversal": number,"p_split": number,"p_status": string }; Returns: Json
                           },
"ride_live_payment_view":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_live_prepare_charge":
{ Args: { "p_leg": string,"p_user": string }; Returns: Json
                           },
"ride_live_route_claim":
{ Args: { "p_leg": string,"p_request": string }; Returns: Json
                           },
"ride_live_route_commit":
{ Args: { "p_leg": string,"p_path": Json,"p_request": string,"p_seconds": number }; Returns: boolean
                           },
"ride_make_share_code":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"ride_mark_at_pickup":
{ Args: { "p_leg": string }; Returns: string
                           },
"ride_market_catalog":
{ Args: { "p_at"?: string,"p_destination"?: string,"p_origin"?: string }; Returns: Json
                           },
"ride_measure_commit":
{ Args: { "p_geometry": Json,"p_meters": number,"p_minutes": number,"p_route": string,"p_user": string,"p_version": number }; Returns: boolean
                           },
"ride_measure_input":
{ Args: { "p_route": string,"p_user": string }; Returns: Json
                           },
"ride_my_accounts":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_cessions":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_companions":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_places":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_rentals":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_rider_invites":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_my_withdrawal_terms":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_navigation_data":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_network_open":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ride_no_show":
{ Args: { "p_key": string,"p_leg": string }; Returns: Json
                           },
"ride_notify_me":
{ Args: { "p_point": Json }; Returns: Json
                           },
"ride_notify_me_cancel":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"ride_notify_me_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_observe_invoice_payment":
{ Args: { "p_environment": string,"p_fact": Json,"p_invoice": string }; Returns: Json
                           },
"ride_observe_order_payment":
{ Args: { "p_environment": string,"p_fact": Json,"p_order": string }; Returns: string
                           },
"ride_offer_assistance":
{ Args: { "p_leg": string }; Returns: string
                           },
"ride_open_help":
{ Args: { "p_leg": string,"p_reason": string }; Returns: string
                           },
"ride_open_invoice_payment":
{ Args: { "p_invoice": string }; Returns: Json
                           },
"ride_open_payment_order":
{ Args: { "p_leg": string,"p_method": string }; Returns: string
                           },
"ride_order_desk":
{ Args: { "p_leg"?: string }; Returns: Json
                           },
"ride_order_provider_intent":
{ Args: { "p_environment": string,"p_order": string }; Returns: Json
                           },
"ride_order_receipt":
{ Args: { "p_order": string }; Returns: Json
                           },
"ride_order_statement":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_org_report":
{ Args: { "p_account": string,"p_month": string }; Returns: Json
                           },
"ride_passenger_updates":
{ Args: { "p_forward"?: boolean }; Returns: Json
                           },
"ride_pickup_cue":
{ Args: { "p_key": string,"p_leg": string }; Returns: boolean
                           },
"ride_pilot_report":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_pool_answer":
{ Args: { "p_accept": boolean,"p_key": string,"p_request": string }; Returns: Json
                           },
"ride_pool_board":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_pool_estimate":
{ Args: { "p_destination": string,"p_kind": string,"p_origin": string,"p_pickup_at": string,"p_seats": number }; Returns: Json
                           },
"ride_pool_receipt":
{ Args: { "p_request": string }; Returns: Json
                           },
"ride_pool_request":
{ Args: { "p_destination": string,"p_key": string,"p_kind": string,"p_max_detour_minutes": number,"p_max_walk_minutes": number,"p_origin": string,"p_pickup_at": string,"p_price_cap_cents": number,"p_seats": number }; Returns: Json
                           },
"ride_pool_withdraw":
{ Args: { "p_key": string,"p_request": string }; Returns: Json
                           },
"ride_prepare_invoice_payment":
{ Args: { "p_environment": string,"p_invoice": string,"p_user": string }; Returns: Json
                           },
"ride_prepare_order_payment":
{ Args: { "p_environment": string,"p_order": string,"p_payer": string }; Returns: Json
                           },
"ride_prepare_order_refund":
{ Args: { "p_actor": string,"p_case": string,"p_environment": string,"p_evidence": string,"p_extras": number }; Returns: Json
                           },
"ride_prepare_route":
{ Args: { "p_booking": string,"p_destination": Json,"p_destination_area": string,"p_key": string,"p_origin": Json,"p_origin_area": string,"p_service_endpoint": string }; Returns: Json
                           },
"ride_progress":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_propose_amendment":
{ Args: { "p_key": string,"p_leg": string,"p_pickup_at"?: string,"p_route": string }; Returns: Json
                           },
"ride_propose_extension":
{ Args: { "p_key": string,"p_km": number,"p_leg": string,"p_minutes": number }; Returns: Json
                           },
"ride_provider_used":
{ Args: { "p_kind": string,"p_ok": boolean,"p_provider": string }; Returns: undefined
                           },
"ride_public_gate":
{ Args: { "p_key": string }; Returns: string
                           },
"ride_public_progress":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_purge_dossier_rows":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"ride_push_ready":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ride_quote":
{ Args: { "p_booking": string,"p_key": string,"p_legs": Json,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_accessible":
{ Args: { "p_assistance": string,"p_booking": string,"p_companion": boolean,"p_key": string,"p_legs": Json,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_block":
{ Args: { "p_block": string,"p_destination": string,"p_key": string,"p_origin": string,"p_route"?: string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_for_dependent":
{ Args: { "p_consent": boolean,"p_dependent": string,"p_key": string,"p_legs": Json,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_funded":
{ Args: { "p_cost_center": string,"p_grant"?: string,"p_key": string,"p_legs": Json,"p_program": string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_intercity":
{ Args: { "p_key": string,"p_legs": Json,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_moto":
{ Args: { "p_destination": string,"p_key": string,"p_origin": string,"p_roads": (string)[],"p_route"?: string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_payment_terms":
{ Args: { "p_quote": string }; Returns: Json
                           },
"ride_quote_sponsored":
{ Args: { "p_key": string,"p_legs": Json,"p_mandate": string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_taxi":
{ Args: { "p_destination": string,"p_key": string,"p_origin": string,"p_route"?: string,"p_scheduled_at": string }; Returns: Json
                           },
"ride_quote_with_access":
{ Args: { "p_assistance": string,"p_booking": string,"p_key": string,"p_legs": Json,"p_scheduled_at": string }; Returns: Json
                           },
"ride_rank_commit":
{ Args: { "p_request": string,"p_route": string,"p_rows": Json }; Returns: number
                           },
"ride_rank_input":
{ Args: { "p_route": string }; Returns: Json
                           },
"ride_rate":
{ Args: { "p_leg": string,"p_stars": number }; Returns: undefined
                           },
"ride_rate_pair":
{ Args: { "p_leg": string,"p_stars": number }; Returns: boolean
                           },
"ride_read_cue":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_rebook_shuttle_seat":
{ Args: { "p_departure": string,"p_key": string,"p_seat": string }; Returns: Json
                           },
"ride_record_withdrawal":
{ Args: { "p_environment": string,"p_key": string,"p_net": number,"p_reference": string,"p_status": string,"p_wallet": string }; Returns: string
                           },
"ride_recording_notice":
{ Args: { "p_agree": boolean,"p_leg": string }; Returns: boolean
                           },
"ride_recover_pin":
{ Args: { "p_leg": string,"p_proof": string,"p_protocol": string }; Returns: Json
                           },
"ride_redeem_voucher":
{ Args: { "p_leg": string,"p_method": string }; Returns: Json
                           },
"ride_refund_order_source":
{ Args: { "p_case": string,"p_extras": number,"p_origin": string,"p_reference": string }; Returns: string
                           },
"ride_register_dependent":
{ Args: { "p_account": string,"p_age_band": string,"p_key": string,"p_label": string,"p_legal_basis": string }; Returns: string
                           },
"ride_register_interest":
{ Args: { "p_leg": string }; Returns: undefined
                           },
"ride_remove_member":
{ Args: { "p_account": string,"p_key": string,"p_member": string }; Returns: boolean
                           },
"ride_remove_shift":
{ Args: { "p_shift": string }; Returns: Json
                           },
"ride_rental_offers":
{ Args: { "p_pickup"?: string }; Returns: Json
                           },
"ride_rental_receipt":
{ Args: { "p_booking": string }; Returns: Json
                           },
"ride_reopen_dossier":
{ Args: { "p_dossier": string }; Returns: boolean
                           },
"ride_report_eta":
{ Args: { "p_leg": string,"p_minutes": number }; Returns: undefined
                           },
"ride_request_begin":
{ Args: { "p_destination": Json,"p_key": string,"p_notice"?: string,"p_origin": Json }; Returns: Json
                           },
"ride_request_confirm":
{ Args: { "p_expected_cents": number,"p_quote": string }; Returns: Json
                           },
"ride_request_modality":
{ Args: { "p_at"?: string,"p_destination": string,"p_modality": string,"p_origin": string }; Returns: Json
                           },
"ride_request_order_review":
{ Args: { "p_cents": number,"p_key": string,"p_order": string,"p_reason": string }; Returns: string
                           },
"ride_request_trip_grant":
{ Args: { "p_account": string,"p_cost_center": string,"p_from": string,"p_key": string,"p_program": string,"p_purpose": string,"p_until": string }; Returns: string
                           },
"ride_request_withdrawal":
{ Args: { "p_cents": number,"p_fee": number,"p_key": string }; Returns: string
                           },
"ride_reserve_contingency":
{ Args: { "p_choice": string,"p_key": string,"p_leg": string,"p_new_pickup": string }; Returns: Json
                           },
"ride_reserve_flight":
{ Args: { "p_flight_ref": string,"p_leg": string }; Returns: Json
                           },
"ride_reserve_state":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_resolve":
{ Args: { "p_key": string,"p_leg": string,"p_to": string }; Returns: Json
                           },
"ride_resolve_with_evidence":
{ Args: { "p_boarded_at": string,"p_ended_at": string,"p_evidence_ref": string,"p_key": string,"p_leg": string }; Returns: Json
                           },
"ride_return_dossier":
{ Args: { "p_dossier": string,"p_kinds": (string)[],"p_reason": string }; Returns: boolean
                           },
"ride_review_driver":
{ Args: { "p_approve": boolean,"p_driver": string,"p_valid_until": string }; Returns: Json
                           },
"ride_revoke_account_invite":
{ Args: { "p_id": string }; Returns: boolean
                           },
"ride_revoke_companion":
{ Args: { "p_companion": string }; Returns: boolean
                           },
"ride_revoke_guest_invite":
{ Args: { "p_id": string }; Returns: boolean
                           },
"ride_revoke_rider_invite":
{ Args: { "p_id": string }; Returns: boolean
                           },
"ride_rider_invite":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_route_cases":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_route_detail":
{ Args: { "p_route": string }; Returns: Json
                           },
"ride_route_waypoints":
{ Args: { "p_instruction": string,"p_route": string,"p_stops": Json }; Returns: undefined
                           },
"ride_safety_case":
{ Args: { "p_category": string,"p_key": string,"p_leg": string,"p_parent"?: string }; Returns: string
                           },
"ride_safety_status":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_sandbox_claim_send":
{ Args: { "p_leg": string }; Returns: boolean
                           },
"ride_sandbox_find_charge":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_sandbox_observe_charge":
{ Args: { "p_amount": number,"p_customer": string,"p_invoice": string,"p_leg": string,"p_payment": string,"p_refunded": number,"p_status": string }; Returns: Json
                           },
"ride_sandbox_payment_view":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_sandbox_prepare_charge":
{ Args: { "p_leg": string,"p_user": string }; Returns: Json
                           },
"ride_save_cost_center":
{ Args: { "p_account": string,"p_active": boolean,"p_code": string,"p_label": string }; Returns: string
                           },
"ride_search_places":
{ Args: { "p_area"?: string,"p_search": string }; Returns: Json
                           },
"ride_search_stop":
{ Args: { "p_key": string,"p_leg": string }; Returns: string
                           },
"ride_search_view":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_send_position":
{ Args: { "p_accuracy": number,"p_at": string,"p_lat": number,"p_leg": string,"p_lng": number }; Returns: boolean
                           },
"ride_set_access":
{ Args: { "p_assistance": string,"p_cue": string,"p_leg": string,"p_share": boolean }; Returns: Json
                           },
"ride_set_account_admin":
{ Args: { "p_account": string,"p_admin": boolean,"p_member": string }; Returns: boolean
                           },
"ride_set_account_limit":
{ Args: { "p_account": string,"p_cents": number,"p_method": string }; Returns: boolean
                           },
"ride_set_companion":
{ Args: { "p_companion": string,"p_notices": (string)[],"p_pays": boolean }; Returns: boolean
                           },
"ride_set_member_limit":
{ Args: { "p_account": string,"p_cents": number,"p_member": string }; Returns: boolean
                           },
"ride_set_member_role":
{ Args: { "p_account": string,"p_group": string,"p_member": string,"p_role": string }; Returns: boolean
                           },
"ride_set_online":
{ Args: { "p_online": boolean }; Returns: Json
                           },
"ride_set_place_tag":
{ Args: { "p_id": string,"p_tag": string }; Returns: undefined
                           },
"ride_set_vehicle_color":
{ Args: { "p_color": string,"p_dossier": string }; Returns: undefined
                           },
"ride_share_invite":
{ Args: { "p_email": string,"p_leg": string,"p_minutes": number }; Returns: Json
                           },
"ride_share_link":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_share_link_stop":
{ Args: { "p_leg": string }; Returns: boolean
                           },
"ride_share_revoke":
{ Args: { "p_id": string }; Returns: boolean
                           },
"ride_shared_progress":
{ Args: { "p_token": string }; Returns: Json
                           },
"ride_shift_reservation":
{ Args: { "p_key": string,"p_leg": string,"p_new_pickup": string,"p_reason": string }; Returns: Json
                           },
"ride_shuttle_board":
{ Args: { "p_destination": string,"p_origin": string }; Returns: Json
                           },
"ride_store_place":
{ Args: { "p_kind": string,"p_point": Json }; Returns: string
                           },
"ride_submit_dossier":
{ Args: { "p_dossier": string }; Returns: boolean
                           },
"ride_support_contact":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_taxi_moto_options":
{ Args: { "p_at"?: string,"p_destination": string,"p_origin": string }; Returns: Json
                           },
"ride_taxi_moto_state":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_transfer_account":
{ Args: { "p_account": string,"p_key": string,"p_new_owner": string }; Returns: Json
                           },
"ride_transit_cancel":
{ Args: { "p_request": string }; Returns: Json
                           },
"ride_transit_end_use":
{ Args: { "p_request": string }; Returns: Json
                           },
"ride_transit_info":
{ Args: { "p_accessible_only"?: boolean,"p_at"?: string,"p_destination": string,"p_origin": string }; Returns: Json
                           },
"ride_transit_operator_confirm":
{ Args: { "p_confirmation_ref": string,"p_operator": string,"p_request": string,"p_stated_cents": number }; Returns: Json
                           },
"ride_transit_operator_decline":
{ Args: { "p_operator": string,"p_reason": string,"p_request": string }; Returns: Json
                           },
"ride_transit_operator_end":
{ Args: { "p_operator": string,"p_request": string,"p_stated_cents"?: number }; Returns: Json
                           },
"ride_transit_options":
{ Args: { "p_area": string }; Returns: Json
                           },
"ride_transit_request":
{ Args: { "p_area": string,"p_key": string,"p_kind": string,"p_line"?: string,"p_operator": string }; Returns: Json
                           },
"ride_transit_requests":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"ride_transition":
{ Args: { "p_key": string,"p_leg": string,"p_to": string }; Returns: Json
                           },
"ride_trip_driver_identity":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_trip_view":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_trust_overview":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_validate_capacity":
{ Args: { "p_accessible": boolean,"p_driver": string,"p_reference": string,"p_seats": number,"p_tools": boolean,"p_until": string }; Returns: undefined
                           },
"ride_validate_vehicle_features":
{ Args: { "p_driver": string,"p_luggage": number,"p_pets": boolean,"p_propulsion": string,"p_reference": string,"p_standard": string }; Returns: undefined
                           },
"ride_verify_access_equipment":
{ Args: { "p_driver": string,"p_inspected": string,"p_kind": string,"p_trained": string,"p_until": string }; Returns: undefined
                           },
"ride_verify_boarding":
{ Args: { "p_key": string,"p_leg": string,"p_pin": string }; Returns: Json
                           },
"ride_verify_route":
{ Args: { "p_meters": number,"p_minutes": number,"p_reference": string,"p_route": string }; Returns: Json
                           },
"ride_voucher_hold":
{ Args: { "p_leg": string }; Returns: Json
                           },
"ride_wellness_ack":
{ Args: { "p_leg": string }; Returns: boolean
                           },
"ride_withdraw_dependent":
{ Args: { "p_dependent": string }; Returns: boolean
                           },
"ride_withdrawal_provider_view":
{ Args: { "p_actor"?: string,"p_environment": string,"p_key": string }; Returns: Json
                           },
"run_retention_purge":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"save_my_occupations":
{ Args: { "p_others"?: (string)[],"p_primary": string,"p_registries"?: Json }; Returns: undefined
                           },
"save_my_service_project":
{ Args: { "p_expected_revision": number,"p_steps": Json }; Returns: Json
                           },
"search_providers":
{ Args: { "p_limit"?: number,"p_neighborhood"?: string,"p_occupation": string,"p_offset"?: number,"p_radius_km"?: number,"p_scope"?: string }; Returns: {
              "avatar_path": string,"bio": string,"display_name": string,"distance_km": number,"is_primary": boolean,"main_occupation": string,"other_occupations": (string)[],"place_name": string,"price_max_cents": number,"price_min_cents": number,"provider_id": string,"rating_avg": number,"rating_count": number,"registry_status": Database["public"]['Enums']["registry_status"],"slug": string,"unit": Database["public"]['Enums']["price_unit"]
            }[]
                           },
"service_commission_options":
{ Args: Record<PropertyKey, never>; Returns: {
              "accepted_at": string,"applies_from": string,"charging_enabled": boolean,"occupation_slug": string,"terms_reference": string,"version": string
            }[]
                           },
"service_pro_sales_allowed":
{ Args: { "p_provider": string }; Returns: boolean
                           },
"set_booking_address":
{ Args: { "p_booking": string,"p_complement"?: string,"p_number": string,"p_reference"?: string,"p_street": string }; Returns: undefined
                           },
"set_weekly_hours":
{ Args: { "p_end": string,"p_start": string,"p_weekdays": (number)[] }; Returns: undefined
                           },
"slug_available":
{ Args: { "p_slug": string }; Returns: boolean
                           },
"start_provider":
{ Args: { "p_coverage": string,"p_display_name": string,"p_neighborhood": string,"p_occupation": string,"p_others"?: (string)[],"p_registry_number"?: string,"p_registry_uf"?: string }; Returns: Json
                           },
"store_provider_payment_secret":
{ Args: { "p_provider": string,"p_secret": string }; Returns: string
                           },
"submit_daily_report":
{ Args: { "p_activities"?: string,"p_meals"?: string,"p_mood"?: string,"p_notes"?: string,"p_shift": string }; Returns: string
                           },
"submit_provider_for_review":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["provider_status"]
                           },
"take_assist_quota":
{ Args: { "p_limit": number,"p_user": string }; Returns: boolean
                           },
"team_attendance_action":
{ Args: { "p_action": string,"p_data": Json }; Returns: Json
                           },
"team_attendance_dashboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_shift_agenda":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_shift_export":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"team_shifts_action":
{ Args: { "p_action": string,"p_data": Json }; Returns: Json
                           },
"team_shifts_dashboard":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"track_journey_step":
{ Args: { "p_attempt": string,"p_has_account": boolean,"p_journey": string,"p_phase": string,"p_step": string,"p_surface": string,"p_ui_version": string }; Returns: undefined
                           },
"transition_booking":
{ Args: { "p_booking": string,"p_reason"?: string,"p_to": Database["public"]['Enums']["booking_status"] }; Returns: Database["public"]['Enums']["booking_status"]
                           },
"unblock_user":
{ Args: { "p_blocked": string }; Returns: undefined
                           },
"withdraw_background_check":
{ Args: { "p_version": string }; Returns: number
                           }
          }
          Enums: {
            "billing_model": "comissao_primeiro_servico"|"so_assinatura"|"sob_consulta_juridica","booking_origin": "platform"|"own","booking_status": "requested"|"accepted"|"paid"|"in_progress"|"completed"|"released"|"canceled"|"disputed","consent_purpose": "terms"|"privacy"|"marketing"|"background_check"|"location"|"age_declaration"|"ai_assist"|"ride_notice","data_request_kind": "export"|"delete","document_status": "submitted"|"accepted"|"rejected"|"purged","notification_channel": "whatsapp"|"email"|"push","notification_status": "queued"|"sending"|"sent"|"failed"|"skipped","payment_method": "pix"|"credit_card"|"boleto"|"undefined","payment_status": "pending"|"confirmed"|"received"|"held"|"released"|"refunded"|"failed"|"canceled","plan_code": "free"|"pro","price_unit": "hora"|"dia"|"servico"|"m2"|"sessao"|"plantao"|"mes"|"projeto"|"km"|"pacote"|"pagina"|"palavra"|"aula"|"evento"|"visita","proposal_status": "sent"|"accepted"|"declined"|"withdrawn","provider_kind": "autonomo"|"autonomo_ou_empresa"|"somente_empresa_licenciada","provider_status": "draft"|"pending_review"|"approved"|"suspended","quote_status": "draft"|"sent"|"accepted"|"declined"|"expired","registry_status": "not_required"|"informed"|"confirmed"|"rejected","request_status": "open"|"matched"|"closed"|"canceled","service_location": "domicilio"|"online"|"estabelecimento"|"empresa_cliente"|"externo","shift_status": "open"|"offered"|"assigned"|"checked_in"|"completed"|"canceled"|"no_show","subscription_status": "pending"|"trialing"|"active"|"past_due"|"canceled","user_role": "client"|"provider","verification_step": "documento_selfie"|"cadastro_fiscal"|"registro_profissional"|"antecedentes"|"certificado_curso"|"cnh"|"licenca_orgao"|"seguro_rc"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "billing_model": ["comissao_primeiro_servico", "so_assinatura", "sob_consulta_juridica"],"booking_origin": ["platform", "own"],"booking_status": ["requested", "accepted", "paid", "in_progress", "completed", "released", "canceled", "disputed"],"consent_purpose": ["terms", "privacy", "marketing", "background_check", "location", "age_declaration", "ai_assist", "ride_notice"],"data_request_kind": ["export", "delete"],"document_status": ["submitted", "accepted", "rejected", "purged"],"notification_channel": ["whatsapp", "email", "push"],"notification_status": ["queued", "sending", "sent", "failed", "skipped"],"payment_method": ["pix", "credit_card", "boleto", "undefined"],"payment_status": ["pending", "confirmed", "received", "held", "released", "refunded", "failed", "canceled"],"plan_code": ["free", "pro"],"price_unit": ["hora", "dia", "servico", "m2", "sessao", "plantao", "mes", "projeto", "km", "pacote", "pagina", "palavra", "aula", "evento", "visita"],"proposal_status": ["sent", "accepted", "declined", "withdrawn"],"provider_kind": ["autonomo", "autonomo_ou_empresa", "somente_empresa_licenciada"],"provider_status": ["draft", "pending_review", "approved", "suspended"],"quote_status": ["draft", "sent", "accepted", "declined", "expired"],"registry_status": ["not_required", "informed", "confirmed", "rejected"],"request_status": ["open", "matched", "closed", "canceled"],"service_location": ["domicilio", "online", "estabelecimento", "empresa_cliente", "externo"],"shift_status": ["open", "offered", "assigned", "checked_in", "completed", "canceled", "no_show"],"subscription_status": ["pending", "trialing", "active", "past_due", "canceled"],"user_role": ["client", "provider"],"verification_step": ["documento_selfie", "cadastro_fiscal", "registro_profissional", "antecedentes", "certificado_curso", "cnh", "licenca_orgao", "seguro_rc"]
          }
        }
} as const
