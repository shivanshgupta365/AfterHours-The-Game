import { createClient } from '@supabase/supabase-js';
import { requireVerifiedAccount } from '../_shared/auth.js';
import { json, requestJson, type ApiRequest, type ApiResponse } from '../_shared/http.js';
import { withSpacetimeConnection } from '../_shared/spacetime.js';

interface DeleteBody {
  confirmation?: string;
}

export default async function deleteAccount(
  request: ApiRequest,
  response: ApiResponse,
): Promise<void> {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST');
    json(response, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  try {
    const account = await requireVerifiedAccount(request);
    const body = await requestJson<DeleteBody>(request);
    if (body.confirmation !== 'DELETE') {
      json(response, 400, { error: 'CONFIRMATION_REQUIRED' });
      return;
    }

    const supabaseUrl = process.env.SUPABASE_URL?.trim();
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('ACCOUNT_DELETION_NOT_CONFIGURED');
    }

    await withSpacetimeConnection(account.accessToken, async connection => {
      await connection.reducers.requestAccountDeletion({ confirmation: 'DELETE' });
    });

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await admin.auth.admin.deleteUser(account.accountId, false);
    if (error) throw new Error('AUTH_ACCOUNT_DELETION_FAILED');

    json(response, 200, { deleted: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'ACCOUNT_DELETION_FAILED';
    const status =
      code === 'AUTH_REQUIRED' || code === 'AUTH_INVALID'
        ? 401
        : code === 'VERIFIED_EMAIL_REQUIRED'
          ? 403
          : code === 'ACCOUNT_DELETION_NOT_CONFIGURED'
            ? 503
            : 502;
    json(response, status, { error: code });
  }
}
