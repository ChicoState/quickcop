import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { SupabaseService } from '../supabase/supabase.service';

export type AuthedRequest = Request & {
  user: { id: string; sessionId?: string };
};

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(private readonly supabase: SupabaseService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const authorization = req.headers.authorization;
    const parts =
      typeof authorization === 'string'
        ? authorization.trim().split(/\s+/)
        : [];
    if (
      parts.length !== 2 ||
      parts[0].toLowerCase() !== 'bearer' ||
      !parts[1]
    ) {
      throw new UnauthorizedException();
    }

    try {
      const { data, error } = await this.supabase.admin.auth.getUser(parts[1]);
      if (error || !data.user) throw new UnauthorizedException();

      let sessionId: string | undefined;
      try {
        const claims = JSON.parse(
          Buffer.from(parts[1].split('.')[1], 'base64url').toString('utf8'),
        ) as { session_id?: unknown };
        if (
          typeof claims.session_id === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            claims.session_id,
          )
        )
          sessionId = claims.session_id;
      } catch {
        // Other endpoints still use the verified user; push registration requires a session ID.
      }
      req.user = { id: data.user.id, sessionId };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
