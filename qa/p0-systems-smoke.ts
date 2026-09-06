import { DbConnection } from "../src/module_bindings/index.ts";
import { GAME_CONFIG } from "../spacetimedb/src/game_config.ts";

const host = process.env.SPACETIMEDB_HOST ?? "ws://127.0.0.1:3000";
const database =
  process.env.SPACETIMEDB_DB_NAME ?? "afterhours-p0-systems-20260906-qa1";
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 15_000);
const blackoutTimeoutMs = Number(
  process.env.BLACKOUT_TIMEOUT_MS ??
    Number(
      (GAME_CONFIG.worldPulseIntervalMicros *
        GAME_CONFIG.demoBlackoutEveryPulses) /
        1_000n,
    ) +
      60_000,
);
const worldTickTimeoutMs = Number(
  process.env.WORLD_TICK_TIMEOUT_MS ??
    Number(GAME_CONFIG.worldTickIntervalMicros / 1_000n) + 30_000,
);
const testAdminPassword = process.env.TEST_ADMIN_PASSWORD;

type Client = {
  connection: DbConnection;
  identityHex: string;
  token: string;
};

type InventorySnapshot = {
  materials: number;
  water: number;
  tech: number;
  energy: number;
  supply: number;
};

const subscriptionQueries = [
  "SELECT * FROM player",
  "SELECT * FROM inventory",
  "SELECT * FROM player_economy",
  "SELECT * FROM world",
  "SELECT * FROM tile",
  "SELECT * FROM trade_offer",
  "SELECT * FROM market_price",
  "SELECT * FROM regional_blackout",
  "SELECT * FROM blackout_contribution",
  "SELECT * FROM my_admin_access",
  "SELECT * FROM admin_event_log",
];

function fail(message: string): never {
  throw new Error(message);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function rows<T>(iterable: Iterable<T>): T[] {
  return [...iterable];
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

function inventory(client: Client, identityHex: string): InventorySnapshot {
  const row = rows(client.connection.db.inventory.iter()).find(
    (candidate) => candidate.identity.toHexString() === identityHex,
  );
  if (!row) fail(`Inventory ${identityHex.slice(0, 8)} is missing.`);
  return {
    materials: row.materials,
    water: row.water,
    tech: row.tech,
    energy: row.energy,
    supply: row.supply,
  };
}

function economy(client: Client, identityHex: string) {
  const row = rows(client.connection.db.playerEconomy.iter()).find(
    (candidate) => candidate.identity.toHexString() === identityHex,
  );
  if (!row) fail(`Economy ${identityHex.slice(0, 8)} is missing.`);
  return row;
}

function world(client: Client) {
  const row = rows(client.connection.db.world.iter())[0];
  if (!row) fail("World row is missing.");
  return row;
}

function blackout(client: Client) {
  const row = rows(client.connection.db.regionalBlackout.iter())[0];
  if (!row) fail("Regional blackout row is missing.");
  return row;
}

function marketPrice(client: Client, resource: string) {
  const row = rows(client.connection.db.marketPrice.iter()).find(
    (candidate) => candidate.resource === resource,
  );
  if (!row) fail(`Market price for ${resource} is missing.`);
  return row;
}

function adminAccess(client: Client) {
  const row = rows(client.connection.db.myAdminAccess.iter())[0];
  if (!row) fail("Per-identity admin access view is missing.");
  return row;
}

function sameInventory(
  left: InventorySnapshot,
  right: InventorySnapshot,
): boolean {
  return (
    left.materials === right.materials &&
    left.water === right.water &&
    left.tech === right.tech &&
    left.energy === right.energy &&
    left.supply === right.supply
  );
}

async function main(): Promise<void> {
  let alpha: Client | undefined;
  let beta: Client | undefined;
  let alphaReconnect: Client | undefined;

  try {
    alpha = await connect();
    if (rows(alpha.connection.db.player.iter()).length !== 0) {
      fail(
        `Smoke database '${database}' is not fresh. Publish a new isolated database name.`,
      );
    }
    beta = await connect();

    await Promise.all([
      alpha.connection.reducers.joinWorld({ displayName: "SYSTEMS-A" }),
      beta.connection.reducers.joinWorld({ displayName: "SYSTEMS-B" }),
    ]);
    await Promise.all(
      [alpha, beta].map((client, index) =>
        waitFor(`client ${index + 1} to replicate both players`, () => {
          return (
            rows(client.connection.db.player.iter()).filter((row) => row.online)
              .length === 2 &&
            rows(client.connection.db.inventory.iter()).length === 2 &&
            rows(client.connection.db.playerEconomy.iter()).length === 2
          );
        }),
      ),
    );

    for (const client of [alpha, beta]) {
      const startingCredits = economy(alpha, client.identityHex).credits;
      if (startingCredits !== GAME_CONFIG.starterCredits) {
        fail(
          `New player ${client.identityHex.slice(0, 8)} started with ${startingCredits} credits; expected ${GAME_CONFIG.starterCredits}.`,
        );
      }
    }

    if (adminAccess(alpha).authorized || adminAccess(beta).authorized) {
      fail("Fresh identities unexpectedly received admin access.");
    }
    await alpha.connection.reducers.unlockAdmin({ password: "wrong" });
    await waitFor("invalid admin password denial", () => {
      const access = adminAccess(alpha!);
      return !access.authorized && access.lastResult === "denied";
    });
    if (!testAdminPassword) {
      fail("Set TEST_ADMIN_PASSWORD to the private admin password for this QA database.");
    }
    await alpha.connection.reducers.unlockAdmin({
      password: testAdminPassword,
    });
    await waitFor("identity-scoped admin event access", () => {
      return (
        adminAccess(alpha!).authorized &&
        rows(alpha!.connection.db.adminEventLog.iter()).length > 0 &&
        !adminAccess(beta!).authorized &&
        rows(beta!.connection.db.adminEventLog.iter()).length === 0
      );
    });
    await alpha.connection.reducers.lockAdmin({});
    await waitFor("admin lock and event revocation", () => {
      return (
        !adminAccess(alpha!).authorized &&
        adminAccess(alpha!).lastResult === "locked" &&
        rows(alpha!.connection.db.adminEventLog.iter()).length === 0
      );
    });

    const alphaTradeBefore = inventory(alpha, alpha.identityHex);
    const betaTradeBefore = inventory(alpha, beta.identityHex);
    await alpha.connection.reducers.createTrade({
      giveResource: "materials",
      giveAmount: 1,
      wantResource: "water",
      wantAmount: 1,
    });
    await waitFor("trade offer to replicate to the buyer", () => {
      return rows(beta!.connection.db.tradeOffer.iter()).some(
        (offer) => offer.status === "active",
      );
    });
    const offer = rows(beta.connection.db.tradeOffer.iter()).find(
      (candidate) => candidate.status === "active",
    );
    if (!offer) fail("Active trade offer is missing.");

    const acceptResults = await Promise.allSettled([
      beta.connection.reducers.acceptTrade({ tradeId: offer.id }),
      beta.connection.reducers.acceptTrade({ tradeId: offer.id }),
    ]);
    const acceptSuccesses = acceptResults.filter(
      (result) => result.status === "fulfilled",
    ).length;
    const acceptRejections = acceptResults.filter(
      (result) => result.status === "rejected",
    ).length;
    if (acceptSuccesses !== 1 || acceptRejections !== 1) {
      fail(
        `Concurrent double accept settled ${acceptSuccesses} success/${acceptRejections} rejection; expected 1/1.`,
      );
    }

    await Promise.all(
      [alpha, beta].map((client, index) =>
        waitFor(`client ${index + 1} to converge on atomic trade`, () => {
          const alphaAfter = inventory(client, alpha!.identityHex);
          const betaAfter = inventory(client, beta!.identityHex);
          const accepted = rows(client.connection.db.tradeOffer.iter()).find(
            (candidate) => candidate.id === offer.id,
          );
          return (
            accepted?.status === "accepted" &&
            alphaAfter.materials === alphaTradeBefore.materials - 1 &&
            alphaAfter.water === alphaTradeBefore.water + 1 &&
            betaAfter.materials === betaTradeBefore.materials + 1 &&
            betaAfter.water === betaTradeBefore.water - 1 &&
            world(client).tradeCount === 1n
          );
        }),
      ),
    );

    const techBaseline = marketPrice(alpha, "tech");
    if (
      techBaseline.buyPrice !== 5 ||
      techBaseline.sellPrice !== 3 ||
      techBaseline.scarcityActive
    ) {
      fail("Fresh Tech market baseline is not 5/3 with scarcity off.");
    }

    const alphaEnergyBefore = inventory(alpha, alpha.identityHex).energy;
    const betaTechBefore = inventory(alpha, beta.identityHex).tech;
    const alphaCreditsBefore = economy(alpha, alpha.identityHex).credits;
    const betaCreditsBefore = economy(alpha, beta.identityHex).credits;
    await Promise.all([
      alpha.connection.reducers.marketBuy({ resource: "energy", amount: 4 }),
      beta.connection.reducers.marketBuy({ resource: "tech", amount: 2 }),
    ]);

    await Promise.all(
      [alpha, beta].map((client, index) =>
        waitFor(`client ${index + 1} to replicate both market buys`, () => {
          return (
            inventory(client, alpha!.identityHex).energy ===
              alphaEnergyBefore + 4 &&
            inventory(client, beta!.identityHex).tech === betaTechBefore + 2 &&
            economy(client, alpha!.identityHex).credits ===
              alphaCreditsBefore - 20 &&
            economy(client, beta!.identityHex).credits ===
              betaCreditsBefore - 10
          );
        }),
      ),
    );

    const blackoutWaitStartedAt = Date.now();
    await waitFor(
      "forced fourth-pulse East Tech blackout",
      () => {
        const state = blackout(alpha!);
        return (
          state.active &&
          state.district === "east" &&
          state.resource === "tech" &&
          world(alpha!).lastPulseTotal === 7
        );
      },
      blackoutTimeoutMs,
    );
    const blackoutWaitMs = Date.now() - blackoutWaitStartedAt;
    if (blackoutWaitMs > blackoutTimeoutMs) {
      fail(`Blackout exceeded ${blackoutTimeoutMs}ms bound.`);
    }

    const activeBlackout = blackout(alpha);
    const responseWindowMicros =
      activeBlackout.expiresAt.microsSinceUnixEpoch -
      activeBlackout.startedAt.microsSinceUnixEpoch;
    if (responseWindowMicros !== GAME_CONFIG.blackout.durationMicros) {
      fail(
        `Blackout response window is ${responseWindowMicros}µs; expected ${GAME_CONFIG.blackout.durationMicros}µs.`,
      );
    }

    for (const [index, client] of [alpha, beta].entries()) {
      const eastTiles = rows(client.connection.db.tile.iter())
        .filter((tile) => tile.district === "east")
        .sort((left, right) => left.id - right.id);
      const eastIds = eastTiles.map((tile) => tile.id);
      if (JSON.stringify(eastIds) !== JSON.stringify([3, 7, 11, 12, 16])) {
        fail(`Client ${index + 1} received unexpected East tiles: ${eastIds}.`);
      }
      if (eastTiles.some((tile) => tile.online)) {
        fail(`Client ${index + 1} still sees an online East tile.`);
      }
      const nonEastTiles = rows(client.connection.db.tile.iter()).filter(
        (tile) => tile.district !== "east",
      );
      if (nonEastTiles.some((tile) => !tile.online)) {
        fail(`Client ${index + 1} sees a non-East tile offline.`);
      }
      const scarceTech = marketPrice(client, "tech");
      if (
        scarceTech.buyPrice !== 8 ||
        scarceTech.sellPrice !== 5 ||
        !scarceTech.scarcityActive
      ) {
        fail(
          `Client ${index + 1} did not receive the 8/5 Tech scarcity price.`,
        );
      }
    }

    await alpha.connection.reducers.contributeToBlackout({
      resource: "energy",
      amount: 4,
    });
    await Promise.all(
      [alpha, beta].map((client, index) =>
        waitFor(`client ${index + 1} to receive shared Energy progress`, () => {
          const state = blackout(client);
          return (
            state.active &&
            state.energyContributed === 4 &&
            state.techContributed === 0 &&
            state.contributorCount === 1
          );
        }),
      ),
    );

    await beta.connection.reducers.contributeToBlackout({
      resource: "tech",
      amount: 2,
    });
    await Promise.all(
      [alpha, beta].map((client, index) =>
        waitFor(`client ${index + 1} to receive blackout restoration`, () => {
          const state = blackout(client);
          const normalizedTech = marketPrice(client, "tech");
          return (
            !state.active &&
            state.resolution === "cooperative" &&
            state.energyContributed === 4 &&
            state.techContributed === 2 &&
            state.contributorCount === 2 &&
            normalizedTech.buyPrice === 5 &&
            normalizedTech.sellPrice === 3 &&
            !normalizedTech.scarcityActive &&
            rows(client.connection.db.tile.iter()).every(
              (tile) => tile.online,
            ) &&
            !world(client).blackoutActive
          );
        }),
      ),
    );

    const contributionRows = rows(
      alpha.connection.db.blackoutContribution.iter(),
    ).filter((row) => row.blackoutSequence === blackout(alpha).sequence);
    if (
      contributionRows.length !== 2 ||
      !contributionRows.some(
        (row) => row.resource === "energy" && row.amount === 4,
      ) ||
      !contributionRows.some(
        (row) => row.resource === "tech" && row.amount === 2,
      )
    ) {
      fail(
        "Blackout contribution ledger does not contain exact 4 Energy/2 Tech rows.",
      );
    }

    const alphaToken = alpha.token;
    const alphaIdentityHex = alpha.identityHex;
    const tickBeforeDisconnect = world(beta).tickCount;
    alpha.connection.disconnect();
    alpha = undefined;
    await waitFor(
      "world to advance with Alpha disconnected",
      () => {
        return world(beta!).tickCount > tickBeforeDisconnect;
      },
      worldTickTimeoutMs,
    );
    const authoritativeAlphaInventory = inventory(beta, alphaIdentityHex);
    const authoritativeAlphaCredits = economy(beta, alphaIdentityHex).credits;

    alphaReconnect = await connect(alphaToken);
    if (alphaReconnect.identityHex !== alphaIdentityHex) {
      fail("Reconnect token produced a different player identity.");
    }
    await alphaReconnect.connection.reducers.joinWorld({
      displayName: "SYSTEMS-A",
    });
    await waitFor("reconnected client to receive persisted state", () => {
      return (
        sameInventory(
          inventory(alphaReconnect!, alphaIdentityHex),
          authoritativeAlphaInventory,
        ) &&
        economy(alphaReconnect!, alphaIdentityHex).credits ===
          authoritativeAlphaCredits &&
        world(alphaReconnect!).tickCount > tickBeforeDisconnect
      );
    });

    console.log(
      JSON.stringify(
        {
          result: "PASS",
          host,
          database,
          atomicTrade: {
            oneAcceptSucceeded: true,
            duplicateAcceptRejected: true,
          },
          cityMarket: {
            energyPurchase: 4,
            techPurchase: 2,
            baselineTechPrice: "5/3",
          },
          blackout: {
            waitMs: blackoutWaitMs,
            responseWindowMinutes: Number(
              GAME_CONFIG.blackout.durationMicros / 60_000_000n,
            ),
            district: "east",
            resource: "tech",
            offlineTileIds: [3, 7, 11, 12, 16],
            scarcityTechPrice: "8/5",
            restoredBy: "4 Energy + 2 Tech from two players",
          },
          persistence: {
            tickBeforeDisconnect: tickBeforeDisconnect.toString(),
            tickAfterReconnect: world(alphaReconnect).tickCount.toString(),
            identityRestored: true,
            inventoryRestored: true,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    alphaReconnect?.connection.disconnect();
    alpha?.connection.disconnect();
    beta?.connection.disconnect();
  }
}

main().catch((error) => {
  console.error(errorText(error));
  process.exitCode = 1;
});
