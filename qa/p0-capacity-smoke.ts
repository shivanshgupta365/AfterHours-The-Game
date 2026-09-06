import { DbConnection } from "../src/module_bindings/index.ts";

const host = process.env.SPACETIMEDB_HOST ?? "ws://127.0.0.1:3000";
const database =
  process.env.SPACETIMEDB_DB_NAME ?? "afterhours-p0-smoke-20260906-qa1";
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 15_000);
const expectedCapacityError = process.env.EXPECTED_CAPACITY_ERROR ?? "capacity";

type Client = {
  connection: DbConnection;
  identityHex: string;
  token: string;
};

const subscriptionQueries = [
  "SELECT * FROM player",
  "SELECT * FROM inventory",
  "SELECT * FROM player_economy",
];

function fail(message: string): never {
  throw new Error(message);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function waitFor(
  label: string,
  predicate: () => boolean,
  limitMs = timeoutMs,
): Promise<void> {
  const deadline = Date.now() + limitMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  fail(`Timed out waiting for ${label}.`);
}

function connect(token?: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) reject(new Error("Timed out connecting/subscribing."));
    }, timeoutMs);

    let builder = DbConnection.builder()
      .withUri(host)
      .withDatabaseName(database)
      .onConnect((connection, identity, issuedToken) => {
        connection
          .subscriptionBuilder()
          .onApplied(() => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({
              connection,
              identityHex: identity.toHexString(),
              token: issuedToken,
            });
          })
          .onError(() => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error("Subscription failed."));
          })
          .subscribe(subscriptionQueries);
      })
      .onConnectError((_connection, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });

    if (token) builder = builder.withToken(token);
    builder.build();
  });
}

function rows<T>(iterable: Iterable<T>): T[] {
  return [...iterable];
}

function onlineNames(client: Client): string[] {
  return rows(client.connection.db.player.iter())
    .filter((player) => player.online)
    .map((player) => player.displayName)
    .sort();
}

function hasIdentity(
  iterable: Iterable<{ identity: { toHexString(): string } }>,
  identityHex: string,
): boolean {
  return rows(iterable).some(
    (row) => row.identity.toHexString() === identityHex,
  );
}

async function main(): Promise<void> {
  const clients: Client[] = [];
  let reconnect: Client | undefined;
  let eleventh: Client | undefined;
  let tenthReconnect: Client | undefined;
  let eleventhReconnect: Client | undefined;

  try {
    const first = await connect();
    clients.push(first);
    if (rows(first.connection.db.player.iter()).length !== 0) {
      fail(
        `Smoke database '${database}' is not fresh. Publish a new isolated database name.`,
      );
    }

    const firstWave = await Promise.all(
      Array.from({ length: 4 }, () => connect()),
    );
    clients.push(...firstWave);

    await Promise.all(
      clients.map((client, index) =>
        client.connection.reducers.joinWorld({
          displayName: `SMOKE-${String(index + 1).padStart(2, "0")}`,
        }),
      ),
    );

    const expectedFiveNames = Array.from(
      { length: 5 },
      (_, index) => `SMOKE-${String(index + 1).padStart(2, "0")}`,
    ).sort();

    await Promise.all(
      clients.map((client, index) =>
        waitFor(`client ${index + 1} to replicate the five-player wave`, () => {
          return (
            JSON.stringify(onlineNames(client)) ===
            JSON.stringify(expectedFiveNames)
          );
        }),
      ),
    );

    const secondWave = await Promise.all(
      Array.from({ length: 5 }, () => connect()),
    );
    const secondWaveStart = clients.length;
    clients.push(...secondWave);
    await Promise.all(
      secondWave.map((client, index) =>
        client.connection.reducers.joinWorld({
          displayName: `SMOKE-${String(secondWaveStart + index + 1).padStart(2, "0")}`,
        }),
      ),
    );

    const expectedNames = Array.from(
      { length: 10 },
      (_, index) => `SMOKE-${String(index + 1).padStart(2, "0")}`,
    ).sort();

    await Promise.all(
      clients.map((client, index) =>
        waitFor(`client ${index + 1} to replicate all ten players`, () => {
          return (
            JSON.stringify(onlineNames(client)) ===
            JSON.stringify(expectedNames)
          );
        }),
      ),
    );

    for (const [index, client] of clients.entries()) {
      const inventoryCount = rows(client.connection.db.inventory.iter()).length;
      const economyCount = rows(
        client.connection.db.playerEconomy.iter(),
      ).length;
      if (inventoryCount !== 10 || economyCount !== 10) {
        fail(
          `Client ${index + 1} saw ${inventoryCount} inventories and ${economyCount} economy rows; expected 10/10.`,
        );
      }
    }

    eleventh = await connect();
    let capacityError = "";
    try {
      await eleventh.connection.reducers.joinWorld({
        displayName: "SMOKE-11",
      });
      fail(
        "The eleventh distinct player joined while ten players were online.",
      );
    } catch (error) {
      capacityError = errorText(error);
      if (
        !capacityError
          .toLowerCase()
          .includes(expectedCapacityError.toLowerCase())
      ) {
        fail(`Eleventh join rejected with unexpected error: ${capacityError}`);
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
    if (
      hasIdentity(
        clients[0].connection.db.player.iter(),
        eleventh.identityHex,
      ) ||
      hasIdentity(
        clients[0].connection.db.inventory.iter(),
        eleventh.identityHex,
      ) ||
      hasIdentity(
        clients[0].connection.db.playerEconomy.iter(),
        eleventh.identityHex,
      )
    ) {
      fail("Rejected eleventh identity left a partial public row behind.");
    }

    reconnect = await connect(clients[0].token);
    await reconnect.connection.reducers.joinWorld({
      displayName: "SMOKE-01",
    });
    await waitFor("same-identity reconnect at capacity", () => {
      return onlineNames(reconnect!).length === 10;
    });
    reconnect.connection.disconnect();
    reconnect = undefined;

    clients[9].connection.disconnect();
    await waitFor("one capacity slot to become available", () => {
      return onlineNames(clients[0]).length === 9;
    });

    await eleventh.connection.reducers.joinWorld({
      displayName: "SMOKE-11",
    });
    await waitFor("eleventh player to join after a disconnect", () => {
      const names = onlineNames(clients[0]);
      return names.length === 10 && names.includes("SMOKE-11");
    });

    const eleventhToken = eleventh.token;
    eleventh.connection.disconnect();
    eleventh = undefined;
    await waitFor("the eleventh player to release its slot", () => {
      return onlineNames(clients[0]).length === 9;
    });

    tenthReconnect = await connect(clients[9].token);
    await tenthReconnect.connection.reducers.joinWorld({
      displayName: "SMOKE-10",
    });
    await waitFor("the tenth player to reclaim the final slot", () => {
      const names = onlineNames(clients[0]);
      return names.length === 10 && names.includes("SMOKE-10");
    });

    eleventhReconnect = await connect(eleventhToken);
    let returningCapacityError = "";
    try {
      await eleventhReconnect.connection.reducers.joinWorld({
        displayName: "SMOKE-11",
      });
      fail("The returning eleventh player rejoined at capacity.");
    } catch (error) {
      returningCapacityError = errorText(error);
      if (
        !returningCapacityError
          .toLowerCase()
          .includes(expectedCapacityError.toLowerCase())
      ) {
        fail(
          `Returning eleventh player was rejected with an unexpected error: ${returningCapacityError}`,
        );
      }
    }

    for (const [label, invoke] of [
      [
        "market",
        () =>
          eleventhReconnect!.connection.reducers.marketBuy({
            resource: "supply",
            amount: 1,
          }),
      ],
      [
        "world action",
        () =>
          eleventhReconnect!.connection.reducers.build({
            tileId: 1,
            buildingKind: "shelter",
          }),
      ],
    ] as const) {
      let actionError = "";
      try {
        await invoke();
        fail(`Rejected eleventh player bypassed capacity via ${label}.`);
      } catch (error) {
        actionError = errorText(error);
        if (!actionError.toLowerCase().includes("join the world")) {
          fail(
            `Rejected eleventh player's ${label} failed for the wrong reason: ${actionError}`,
          );
        }
      }
    }

    const eleventhHex = eleventhReconnect.identityHex;
    const eleventhPlayer = rows(clients[0].connection.db.player.iter()).find(
      (row) => row.identity.toHexString() === eleventhHex,
    );
    if (!eleventhPlayer || eleventhPlayer.online) {
      fail("Rejected eleventh player did not remain an offline retained row.");
    }

    console.log(
      JSON.stringify(
        {
          result: "PASS",
          host,
          database,
          fiveClientPhase: true,
          replicatedPlayersPerClient: 10,
          eleventhRejectedAtCapacity: true,
          sameIdentityReconnectAllowed: true,
          slotReleasedAfterDisconnect: true,
          returningEleventhRejectedAtCapacity: true,
          rejectedEleventhActionGate: {
            market: "rejected",
            worldAction: "rejected",
          },
          rejection: capacityError,
          returningRejection: returningCapacityError,
        },
        null,
        2,
      ),
    );
  } finally {
    reconnect?.connection.disconnect();
    eleventh?.connection.disconnect();
    tenthReconnect?.connection.disconnect();
    eleventhReconnect?.connection.disconnect();
    for (const client of clients) client.connection.disconnect();
  }
}

main().catch((error) => {
  console.error(errorText(error));
  process.exitCode = 1;
});
