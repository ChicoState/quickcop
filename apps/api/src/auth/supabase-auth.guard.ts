import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { SupabaseService } from '../supabase/supabase.service';

export type AuthedRequest = Request & { user: { id: string } };

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly logger = new Logger(SupabaseAuthGuard.name);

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
      this.logger.warn('auth_rejected code=missing_bearer');
      throw new UnauthorizedException();
    }

    try {
      const { data, error } = await this.supabase.admin.auth.getUser(parts[1]);
      if (error || !data.user) {
        const classification = classifyProviderError(error);
        this.logger.warn(
          formatProviderDiagnostic('auth_provider_result', classification),
        );
        if (classification.category === 'provider_unavailable') {
          throw new ServiceUnavailableException(
            'Authentication provider is temporarily unavailable.',
          );
        }
        throw new UnauthorizedException();
      }

      req.user = { id: data.user.id };
      return true;
    } catch (error) {
      if (
        error instanceof UnauthorizedException ||
        error instanceof ServiceUnavailableException
      ) {
        throw error;
      }

      const classification = classifyProviderError(error);
      this.logger.error(
        formatProviderDiagnostic('auth_provider_failure', classification),
      );
      if (classification.category === 'provider_unavailable') {
        throw new ServiceUnavailableException(
          'Authentication provider is temporarily unavailable.',
        );
      }
      throw new UnauthorizedException();
    }
  }
}

type ProviderErrorClassification = {
  category: 'credential_rejected' | 'provider_unavailable' | 'unknown';
  code: string;
  status: number | 'none';
};

function classifyProviderError(error: unknown): ProviderErrorClassification {
  const record = asRecord(error);
  const status = typeof record?.status === 'number' ? record.status : 'none';
  const code = safeProviderCode(record?.code);
  const name = typeof record?.name === 'string' ? record.name : '';

  if (
    name === 'AuthRetryableFetchError' ||
    (typeof status === 'number' && (status === 0 || status >= 500))
  ) {
    return { category: 'provider_unavailable', code, status };
  }

  if (
    (typeof status === 'number' &&
      (status === 400 || status === 401 || status === 403)) ||
    /invalid|expired|jwt|session|user_not_found/i.test(code)
  ) {
    return { category: 'credential_rejected', code, status };
  }

  return { category: 'unknown', code, status };
}

function formatProviderDiagnostic(
  event: string,
  classification: ProviderErrorClassification,
) {
  return `${event} category=${classification.category} code=${classification.code} status=${classification.status}`;
}

function safeProviderCode(value: unknown) {
  if (typeof value !== 'string') return 'none';
  return /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? value : 'redacted';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null;
}
