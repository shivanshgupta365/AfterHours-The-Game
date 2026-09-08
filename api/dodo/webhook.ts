import { createHash } from 'node:crypto';
import DodoPayments from 'dodopayments';
import { catalogItem, configuredProduct } from '../_shared/dodoProducts.js';
import { firstHeader, json, rawBody, type ApiRequest, type ApiResponse } from '../_shared/http.js';
import { withSpacetimeConnection } from '../_shared/spacetime.js';

type EntitlementEvent = 'payment.succeeded' | 'refund.succeeded' | 'dispute.opened';

interface PaymentEvidence {
  checkoutId: string;
  currency: string;
  paymentId: string;
  productId: string;
  totalAmount: number;
}

function webhookHeaders(request: ApiRequest): Record<string, string> {
  return Object.fromEntries(
    Object.entries(request.headers).flatMap(([key, value]) => {
      const selected = Array.isArray(value) ? value[0] : value;
      return typeof selected === 'string' ? [[key, selected]] : [];
    }),
  );
}

async function paymentEvidence(
  dodo: DodoPayments,
  event: DodoPayments.Webhooks.UnwrapWebhookEvent,
): Promise<PaymentEvidence> {
  let payment: DodoPayments.Payments.Payment;
  if (event.type === 'payment.succeeded') payment = event.data;
  else if (event.type === 'refund.succeeded' || event.type === 'dispute.opened') {
    payment = await dodo.payments.retrieve(event.data.payment_id);
  } else {
    throw new Error('IGNORED_EVENT');
  }

  const productKey = payment.metadata.afterhours_product_key;
  const item = catalogItem(productKey);
  const expectedProductId = configuredProduct(item);
  const productCart = payment.product_cart ?? [];
  if (
    !payment.checkout_session_id ||
    productCart.length !== 1 ||
    productCart[0].quantity !== 1 ||
    productCart[0].product_id !== expectedProductId ||
    payment.currency !== item.currency ||
    payment.total_amount !== item.expectedAmountMinor
  ) {
    throw new Error('PAYMENT_MISMATCH');
  }

  return {
    checkoutId: payment.checkout_session_id,
    currency: payment.currency,
    paymentId: payment.payment_id,
    productId: productCart[0].product_id,
    totalAmount: payment.total_amount,
  };
}

export const config = { api: { bodyParser: false } };

export default async function webhook(
  request: ApiRequest,
  response: ApiResponse,
): Promise<void> {
  if (request.method !== 'POST') {
    response.setHeader('allow', 'POST');
    json(response, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  try {
    const apiKey = process.env.DODO_PAYMENTS_API_KEY;
    const webhookKey = process.env.DODO_PAYMENTS_WEBHOOK_KEY;
    const integrationProof = process.env.DODO_SPACETIME_INTEGRATION_PROOF;
    if (!apiKey || !webhookKey || !integrationProof) {
      throw new Error('WEBHOOK_NOT_CONFIGURED');
    }

    const raw = await rawBody(request);
    const dodo = new DodoPayments({
      bearerToken: apiKey,
      environment:
        process.env.DODO_ENVIRONMENT === 'live_mode' ? 'live_mode' : 'test_mode',
    });
    const event = dodo.webhooks.unwrap(raw, {
      headers: webhookHeaders(request),
      key: webhookKey,
    });
    if (!['payment.succeeded', 'refund.succeeded', 'dispute.opened'].includes(event.type)) {
      json(response, 202, { accepted: true, handled: false });
      return;
    }

    const evidence = await paymentEvidence(dodo, event);
    const receiptId = firstHeader(request.headers, 'webhook-id');
    if (!receiptId) throw new Error('WEBHOOK_ID_REQUIRED');
    const payloadDigest = createHash('sha256').update(raw).digest('hex');

    await withSpacetimeConnection(
      process.env.SPACETIMEDB_SERVICE_TOKEN,
      async connection => {
        await connection.reducers.applyPaymentReceipt({
          integrationProof,
          receiptId,
          checkoutId: evidence.checkoutId,
          eventType: event.type as EntitlementEvent,
          payloadDigest,
          paidProductId: evidence.productId,
          paidAmountMinor: evidence.totalAmount,
          paidCurrency: evidence.currency,
        });
      },
    );

    json(response, 200, { accepted: true, handled: true });
  } catch (error) {
    const code = error instanceof Error ? error.message : 'WEBHOOK_FAILED';
    if (code === 'IGNORED_EVENT') {
      json(response, 202, { accepted: true, handled: false });
      return;
    }
    const clientError =
      code === 'REQUEST_TOO_LARGE' ||
      code === 'PAYMENT_MISMATCH' ||
      code === 'WEBHOOK_ID_REQUIRED';
    json(response, clientError ? 400 : code === 'WEBHOOK_NOT_CONFIGURED' ? 503 : 401, {
      error: clientError ? code : code === 'WEBHOOK_NOT_CONFIGURED' ? code : 'INVALID_WEBHOOK',
    });
  }
}
