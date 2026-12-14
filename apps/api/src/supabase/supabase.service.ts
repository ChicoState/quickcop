import { Injectable, Logger } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

type AppDatabase = {
  public: {
    Tables: Record<
      string,
      {
        Row: Record<string, unknown>;
        Insert: Record<string, unknown>;
        Update: Record<string, unknown>;
        Relationships: [];
      }
    >;
    Views: Record<string, never>;
    // Alert adapters validate their RPC results before using them.
    Functions: Record<
      string,
      { Args: Record<string, unknown>; Returns: unknown }
    > & {
      claim_watched_product_checks: {
        Args: never;
        Returns: {
          slug: string;
          name: string;
          store: string;
          shopify_url: string;
          claim_id: string;
        }[];
      };
      complete_watched_product_check: {
        Args: {
          p_slug: string;
          p_claim: string;
          p_available: boolean | null;
          p_price: string;
          p_image_url: string | null;
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

@Injectable()
export class SupabaseService {
  // Service-role client: bypasses RLS. Server-side only.
  readonly admin: SupabaseClient<AppDatabase, 'public'>;

  private readonly logger = new Logger(SupabaseService.name);

  constructor() {
    const url = requireEnv('SUPABASE_URL');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const hasExpectedKeyFormat =
      (serviceKey.startsWith('sb_secret_') ||
        serviceKey.split('.').length === 3) &&
      !/\s/.test(serviceKey);

    this.logger.log(
      `supabase_config code=${hasExpectedKeyFormat ? 'loaded' : 'invalid_service_key_format'}`,
    );

    this.admin = createClient<AppDatabase>(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
}
