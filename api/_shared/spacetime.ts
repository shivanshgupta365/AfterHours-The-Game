import { DbConnection } from '../../src/module_bindings/index.js';

const host = process.env.SPACETIMEDB_HOST ?? process.env.VITE_SPACETIMEDB_HOST;
const databaseName =
  process.env.SPACETIMEDB_DB_NAME ?? process.env.VITE_SPACETIMEDB_DB_NAME ?? 'afterhours';

export async function withSpacetimeConnection(
  token: string | undefined,
  operation: (connection: DbConnection) => Promise<void>,
): Promise<void> {
  if (!host) throw new Error('SPACETIME_NOT_CONFIGURED');

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    let connection: DbConnection | undefined;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      connection?.disconnect();
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(() => finish(new Error('SPACETIME_TIMEOUT')), 12_000);

    let builder = DbConnection.builder()
      .withUri(host)
      .withDatabaseName(databaseName)
      .onConnect(async connected => {
        connection = connected;
        try {
          await operation(connected);
          finish();
        } catch (error) {
          finish(error);
        }
      })
      .onConnectError((_context, error) => finish(error));

    if (token) builder = builder.withToken(token);
    connection = builder.build();
  });
}
