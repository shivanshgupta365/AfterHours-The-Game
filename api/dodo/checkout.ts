import DodoPayments from 'dodopayments';
import { requireVerifiedAccount } from '../_shared/auth.js';
import { catalogItem, configuredProduct } from '../_shared/dodoProducts.js';
import { json, requestJson, type ApiRequest, type ApiResponse } from '../_shared/http.js';
import { withSpacetimeConnection } from '../_shared/spacetime.js';

interface CheckoutBody {
  productKey?: string;
}

function publicAppUrl(): string {
  const configured = process.env.AFTERHOURS_APP_URL?.trim();
  if (configured?.startsWith('https://')) return configured.replace(/\/$/, '');
  return 'https://afterhours-dun.vercel.app';
}

function safeError(error: unknown): { status: number; code: string } {
  const code = error instanceof Error ? error.message : 'CHECKOUT_FAILED';
  if (code === 'AUTH_REQUIRED' || code === 'AUTH_INVALID') return { status: 401, code };
  if (code === 'VERIFIED_EMAIL_REQUIRED') return { status: 403, code };
  if (code === 'PRODUCT_NOT_FOUND') return { status: 404, code };
  if (code.endsWith('NOT_CONFIGURED')) return { status: 503, code };
  return { status: 502, code: 'CHECKOUT_FAILED' };
}

export default async function checkout(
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
    const body = await requestJson<CheckoutBody>(request);
    const item = catalogItem(body.productKey);
    const productId = configuredProduct(item);
    const apiKey = process.env.DODO_PAYMENTS_API_KEY;
    if (!apiKey) throw new Error('CHECKOUT_NOT_CONFIGURED');

    const dodo = new DodoPayments({
      bearerToken: apiKey,
      environment:
        process.env.DODO_ENVIRONMENT === 'live_mode' ? 'live_mode' : 'test_mode',
    });
    const appUrl = publicAppUrl();
    const session = await dodo.checkoutSessions.create({
      product_cart: [{ product_id: productId, quantity: 1 }],
      billing_currency: item.currency,
      customer: { email: account.email },
      metadata: {
        afterhours_account_id: account.accountId,
        afterhours_product_key: item.backendKey,
      },
      return_url: `${appUrl}/store?checkout=success`,
      cancel_url: `${appUrl}/store?checkout=cancelled`,
    });
    if (!session.checkout_url) throw new Error('CHECKOUT_FAILED');

    await withSpacetimeConnection(account.accessToken, async connection => {
      await connection.reducers.createPaymentAttempt({
        checkoutId: session.session_id,
        productKey: item.backendKey,
      });
    });

    json(response, 200, {
      checkoutUrl: session.checkout_url,
      checkoutId: session.session_id,
    });
  } catch (error) {
    const safe = safeError(error);
    json(response, safe.status, { error: safe.code });
  }
}
