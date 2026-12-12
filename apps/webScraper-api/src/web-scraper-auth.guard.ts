import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createClient } from "@supabase/supabase-js";

type AuthRequest = {
  headers: { authorization?: string };
} & Partial<AuthenticatedScraperRequest>;

export type AuthenticatedScraperRequest = {
  user: { id: string };
  accessToken: string;
};

@Injectable()
export class WebScraperAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    const token = authorization?.trim().match(/^Bearer +([^\s,]+)$/i)?.[1];
    if (!token) throw signInRequired();

    const supabase = createWebScraperSupabaseClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error && (!error.status || error.status >= 500)) {
      throw new ServiceUnavailableException({
        error: {
          code: "AUTH_UNAVAILABLE",
          message:
            "Sign-in verification is temporarily unavailable. Try again.",
        },
      });
    }
    if (error || !data.user?.id || data.user.is_anonymous) {
      throw signInRequired();
    }

    request.user = { id: data.user.id };
    request.accessToken = token;
    return true;
  }
}

export function createWebScraperSupabaseClient(token?: string) {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const localUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const localKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const [supabaseUrl, publishableKey] =
    !url && !key && process.env.NODE_ENV !== "production"
      ? [localUrl, localKey]
      : [url, key];

  if (!supabaseUrl || !publishableKey) {
    throw new ServiceUnavailableException(
      "Watched items are temporarily unavailable.",
    );
  }

  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    accessToken: token ? async () => token : undefined,
    global: {
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(5_000),
        }),
    },
  });
}

function signInRequired(): UnauthorizedException {
  return new UnauthorizedException({
    error: {
      code: "UNAUTHORIZED",
      message: "Sign in again to access your watched items.",
    },
  });
}
