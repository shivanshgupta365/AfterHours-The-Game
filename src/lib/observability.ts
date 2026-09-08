const RELEASE_ID =
  import.meta.env.VITE_RELEASE_ID ??
  import.meta.env.VERCEL_GIT_COMMIT_SHA ??
  'development';

const PRIVATE_FIELD = /(?:authorization|cookie|email|identity|password|secret|token)/i;

export type ClientErrorArea =
  | 'auth'
  | 'checkout'
  | 'connection'
  | 'reducer'
  | 'render'
  | 'route';

export interface ClientErrorEvent {
  area: ClientErrorArea;
  code: string;
  message: string;
  releaseId: string;
  route: string;
  timestamp: string;
  context?: Record<string, string | number | boolean>;
}

function safeContext(
  context: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> | undefined {
  if (!context) return undefined;

  const sanitized = Object.entries(context).flatMap(([key, value]) => {
    if (PRIVATE_FIELD.test(key)) return [];
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      return [];
    }
    return [[key, typeof value === 'string' ? value.slice(0, 160) : value] as const];
  });

  return sanitized.length > 0 ? Object.fromEntries(sanitized) : undefined;
}

export function captureClientError(
  area: ClientErrorArea,
  code: string,
  error: unknown,
  context?: Record<string, unknown>,
): ClientErrorEvent {
  const message = error instanceof Error ? error.message : String(error);
  const event: ClientErrorEvent = {
    area,
    code,
    message: message.slice(0, 240),
    releaseId: RELEASE_ID,
    route: window.location.pathname,
    timestamp: new Date().toISOString(),
    context: safeContext(context),
  };

  console.error('[afterhours:error]', event);
  window.dispatchEvent(
    new CustomEvent<ClientErrorEvent>('afterhours:client-error', {
      detail: event,
    }),
  );
  return event;
}

export function releaseId(): string {
  return RELEASE_ID;
}
