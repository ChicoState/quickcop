import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { SupabaseAuthGuard } from './supabase-auth.guard';

function context(authorization?: string) {
  const request: { headers: Record<string, string>; user?: { id: string } } = {
    headers: authorization ? { authorization } : {},
  };
  return {
    request,
    executionContext: {
      switchToHttp: () => ({ getRequest: () => request }),
    },
  };
}

describe('SupabaseAuthGuard', () => {
  it('authenticates a valid Supabase access token and attaches its user id', async () => {
    const getUser = jest.fn().mockResolvedValue({
      data: { user: { id: 'user-123' } },
      error: null,
    });
    const guard = new SupabaseAuthGuard({
      admin: { auth: { getUser } },
    } as never);
    const { executionContext, request } = context('Bearer access-token');

    await expect(guard.canActivate(executionContext as never)).resolves.toBe(
      true,
    );
    expect(request.user).toEqual({ id: 'user-123' });
    expect(getUser).toHaveBeenCalledWith('access-token');
  });

  it('returns 401 when Supabase rejects the access token', async () => {
    const guard = new SupabaseAuthGuard({
      admin: {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: { user: null },
            error: new Error('invalid'),
          }),
        },
      },
    } as never);
    const { executionContext } = context('Bearer invalid-token');

    await expect(
      guard.canActivate(executionContext as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('keeps an Auth API credential rejection as 401', async () => {
    const guard = new SupabaseAuthGuard({
      admin: {
        auth: {
          getUser: jest.fn().mockRejectedValue({
            name: 'AuthApiError',
            status: 401,
            code: 'invalid_jwt',
          }),
        },
      },
    } as never);
    const { executionContext } = context('Bearer invalid-token');

    await expect(
      guard.canActivate(executionContext as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns 503 when Supabase cannot be reached instead of misclassifying it as 401', async () => {
    const guard = new SupabaseAuthGuard({
      admin: {
        auth: {
          getUser: jest.fn().mockRejectedValue({
            name: 'AuthRetryableFetchError',
            status: 0,
            code: 'fetch_failed',
          }),
        },
      },
    } as never);
    const { executionContext } = context('Bearer valid-looking-token');

    await expect(
      guard.canActivate(executionContext as never),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
