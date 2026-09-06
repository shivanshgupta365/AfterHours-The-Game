import { Identity } from "spacetimedb";
import { DbConnection } from "../src/module_bindings/index.ts";

const host = process.env.SPACETIMEDB_HOST ?? "ws://127.0.0.1:3000";
const database =
  process.env.SPACETIMEDB_DB_NAME ??
  "afterhours-leave-kick-qa-20260906-0557";
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 15_000);
const kickDurationMicros = 900_000_000n;
const testAdminPassword = process.env.TEST_ADMIN_PASSWORD;

type Client = {
  connection: DbConnection;
  identity: Identity;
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
  "SELECT * FROM operator_profile",
  "SELECT * FROM inventory",
  "SELECT * FROM player_economy",
  "SELECT * FROM building",
  "SELECT * FROM trade_offer",
  "SELECT * FROM my_admin_access",
  "SELECT * FROM admin_event_log",
  "SELECT * FROM my_player_access_status",
  "SELECT * FROM admin_player_access",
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

async function expectReject(
  label: string,
  invoke: () => Promise<void>,
  expectedFragments: readonly string[],
): Promise<string> {
  try {
    await invoke();
  } catch (error) {
    const message = errorText(error);
    const normalized = message.toLowerCase();
    if (
      !expectedFragments.some((fragment) =>
        normalized.includes(fragment.toLowerCase()),
      )
    ) {
      fail(`${label} failed for the wrong reason: ${message}`);
    }
    return message;
  }
  fail(`${label} unexpectedly succeeded.`);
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
              identity,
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

function player(client: Client, identityHex: string) {
  const row = rows(client.connection.db.player.iter()).find(
    (candidate) => candidate.identity.toHexString() === identityHex,
  );
  if (!row) fail(`Player ${identityHex.slice(0, 8)} is missing.`);
  return row;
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

function profile(client: Client, identityHex: string) {
  const row = rows(client.connection.db.operatorProfile.iter()).find(
    (candidate) => candidate.identity.toHexString() === identityHex,
  );
  if (!row) fail(`Profile ${identityHex.slice(0, 8)} is missing.`);
  return row;
}

function ownedBuildings(client: Client, identityHex: string) {
  return rows(client.connection.db.building.iter()).filter(
    (candidate) => candidate.ownerIdentity.toHexString() === identityHex,
  );
}

function accessState(client: Client) {
  const row = rows(client.connection.db.myPlayerAccessStatus.iter())[0];
  if (!row) fail("Per-player access status is missing.");
  return row;
}

function adminAccess(client: Client) {
  const row = rows(client.connection.db.myAdminAccess.iter())[0];
  if (!row) fail("Per-admin access status is missing.");
  return row;
}

function adminTargetAccess(client: Client, identityHex: string) {
  return rows(client.connection.db.adminPlayerAccess.iter()).find(
    (candidate) => candidate.identity.toHexString() === identityHex,
  );
}

function onlineCount(client: Client): number {
  return rows(client.connection.db.player.iter()).filter((row) => row.online)
    .length;
}

function sameInventory(left: InventorySnapshot, right: InventorySnapshot) {
  return (
    left.materials === right.materials &&
    left.water === right.water &&
    left.tech === right.tech &&
    left.energy === right.energy &&
    left.supply === right.supply
  );
}

async function main(): Promise<void> {
  const clients: Client[] = [];
  const fillers: Client[] = [];
  let targetTab: Client | undefined;
  let targetReconnect: Client | undefined;
  let waiter: Client | undefined;
  let stranger: Client | undefined;

  try {
    const admin = await connect();
    const target = await connect();
    clients.push(admin, target);
    if (rows(admin.connection.db.player.iter()).length !== 0) {
      fail(
        `Smoke database '${database}' is not fresh. Publish a new isolated database name.`,
      );
    }

    await Promise.all([
      admin.connection.reducers.joinWorld({ displayName: "MOD-ADMIN" }),
      target.connection.reducers.joinWorld({ displayName: "MOD-TARGET" }),
    ]);
    await waitFor("admin and target to join", () => onlineCount(admin) === 2);

    await target.connection.reducers.updateOperatorProfile({
      displayName: "MOD-TARGET-EDIT",
      role: "builder",
      suitColor: "#11aacc",
      crest: "arc",
    });
    const targetHome = player(admin, target.identityHex).homeTileId;
    await target.connection.reducers.build({
      tileId: targetHome,
      buildingKind: "shelter",
    });
    await target.connection.reducers.marketBuy({
      resource: "materials",
      amount: 1,
    });
    await target.connection.reducers.createTrade({
      giveResource: "materials",
      giveAmount: 1,
      wantResource: "water",
      wantAmount: 1,
    });
    await waitFor("target setup to replicate", () => {
      const currentProfile = profile(admin, target.identityHex);
      return (
        currentProfile.role === "builder" &&
        currentProfile.suitColor === "#11aacc" &&
        currentProfile.crest === "arc" &&
        ownedBuildings(admin, target.identityHex).length === 1 &&
        rows(admin.connection.db.tradeOffer.iter()).some(
          (offer) =>
            offer.creatorIdentity.toHexString() === target.identityHex &&
            offer.status === "active",
        )
      );
    });

    const economyBeforeLeave = economy(admin, target.identityHex);
    const profileBeforeLeave = profile(admin, target.identityHex);
    const buildingBeforeLeave = ownedBuildings(admin, target.identityHex)[0];
    const inventoryWithEscrow = inventory(admin, target.identityHex);
    const leaveOffer = rows(admin.connection.db.tradeOffer.iter()).find(
      (offer) =>
        offer.creatorIdentity.toHexString() === target.identityHex &&
        offer.status === "active",
    );
    if (!leaveOffer) fail("Target's active offer is missing before leave.");

    targetTab = await connect(target.token);
    if (targetTab.identityHex !== target.identityHex) {
      fail("Second tab did not restore the target identity.");
    }

    const nextFillers = await Promise.all(
      Array.from({ length: 8 }, () => connect()),
    );
    fillers.push(...nextFillers);
    clients.push(...nextFillers);
    await Promise.all(
      fillers.map((client, index) =>
        client.connection.reducers.joinWorld({
          displayName: `MOD-FILL-${index + 1}`,
        }),
      ),
    );
    await waitFor("ten-player capacity", () => onlineCount(admin) === 10);

    waiter = await connect();
    await expectReject(
      "eleventh join",
      () => waiter!.connection.reducers.joinWorld({ displayName: "MOD-WAITER" }),
      ["capacity"],
    );

    await target.connection.reducers.leaveWorld({});
    await Promise.all([
      waitFor("target to become offline after leave", () => {
        return !player(admin, target.identityHex).online;
      }),
      waitFor("both target tabs to receive left state", () => {
        return (
          accessState(target).state === "left" &&
          accessState(targetTab!).state === "left"
        );
      }),
      waitFor("leave offer to cancel", () => {
        return rows(admin.connection.db.tradeOffer.iter()).some(
          (offer) => offer.id === leaveOffer.id && offer.status === "cancelled",
        );
      }),
    ]);

    const inventoryAfterLeave = inventory(admin, target.identityHex);
    if (
      inventoryAfterLeave.materials !== inventoryWithEscrow.materials + 1 ||
      inventoryAfterLeave.water !== inventoryWithEscrow.water ||
      inventoryAfterLeave.tech !== inventoryWithEscrow.tech ||
      inventoryAfterLeave.energy !== inventoryWithEscrow.energy ||
      inventoryAfterLeave.supply !== inventoryWithEscrow.supply
    ) {
      fail("Voluntary leave did not refund exactly the escrowed resource.");
    }
    const economyAfterLeave = economy(admin, target.identityHex);
    const profileAfterLeave = profile(admin, target.identityHex);
    const buildingAfterLeave = ownedBuildings(admin, target.identityHex)[0];
    if (
      economyAfterLeave.credits !== economyBeforeLeave.credits ||
      economyAfterLeave.legacy !== economyBeforeLeave.legacy ||
      economyAfterLeave.reputation !== economyBeforeLeave.reputation ||
      economyAfterLeave.heat !== economyBeforeLeave.heat ||
      profileAfterLeave.role !== profileBeforeLeave.role ||
      profileAfterLeave.suitColor !== profileBeforeLeave.suitColor ||
      profileAfterLeave.crest !== profileBeforeLeave.crest ||
      buildingAfterLeave?.id !== buildingBeforeLeave?.id ||
      buildingAfterLeave?.kind !== buildingBeforeLeave?.kind ||
      buildingAfterLeave?.health !== buildingBeforeLeave?.health
    ) {
      fail("Voluntary leave changed persistent operator progress.");
    }

    await expectReject(
      "left player action in original tab",
      () =>
        target.connection.reducers.marketBuy({
          resource: "supply",
          amount: 1,
        }),
      ["join the world"],
    );
    await expectReject(
      "left player action in second tab",
      () =>
        targetTab!.connection.reducers.updateOperatorProfile({
          displayName: "SHOULD-NOT-SAVE",
          role: "watch",
          suitColor: "#ff0000",
          crest: "hex",
        }),
      ["join the world"],
    );

    await waiter.connection.reducers.joinWorld({ displayName: "MOD-WAITER" });
    await waitFor("waiting player to consume released leave slot", () => {
      return onlineCount(admin) === 10;
    });
    await expectReject(
      "left player re-entry while full",
      () => targetTab!.connection.reducers.reenterWorld({}),
      ["capacity"],
    );
    if (
      player(admin, target.identityHex).online ||
      accessState(target).state !== "left"
    ) {
      fail("Failed re-entry at capacity partially activated the target.");
    }

    fillers[0].connection.disconnect();
    await waitFor("capacity slot after filler disconnect", () => {
      return onlineCount(admin) === 9;
    });
    await targetTab.connection.reducers.reenterWorld({});
    await waitFor("explicit same-identity re-entry", () => {
      return (
        player(admin, target.identityHex).online &&
        accessState(targetTab!).state === "active" &&
        onlineCount(admin) === 10
      );
    });
    if (!sameInventory(inventory(admin, target.identityHex), inventoryAfterLeave)) {
      fail("Voluntary re-entry did not restore the preserved inventory.");
    }

    await expectReject(
      "unauthorized kick",
      () =>
        waiter!.connection.reducers.kickPlayer({
          playerIdentity: target.identity,
        }),
      ["unlock", "admin"],
    );
    if (!player(admin, target.identityHex).online) {
      fail("Unauthorized kick changed the target's online state.");
    }

    if (!testAdminPassword) {
      fail("Set TEST_ADMIN_PASSWORD to the private admin password for this QA database.");
    }
    await admin.connection.reducers.unlockAdmin({
      password: testAdminPassword,
    });
    await waitFor("admin grant and player access roster", () => {
      return (
        adminAccess(admin).authorized &&
        Boolean(adminTargetAccess(admin, target.identityHex))
      );
    });
    await expectReject(
      "admin self-kick",
      () => admin.connection.reducers.kickPlayer({ playerIdentity: admin.identity }),
      ["own operator"],
    );

    stranger = await connect();
    await expectReject(
      "unknown-player kick",
      () =>
        admin.connection.reducers.kickPlayer({
          playerIdentity: stranger!.identity,
        }),
      ["player not found"],
    );

    // Re-entry must not bypass the authoritative 10-second trade cooldown.
    // Wait it out before creating a second escrow offer for the kick/refund case.
    await new Promise((resolve) => setTimeout(resolve, 10_500));
    await targetTab.connection.reducers.createTrade({
      giveResource: "materials",
      giveAmount: 1,
      wantResource: "water",
      wantAmount: 1,
    });
    const kickInventoryWithEscrow = inventory(admin, target.identityHex);
    await waitFor("second active offer before kick", () => {
      return rows(admin.connection.db.tradeOffer.iter()).some(
        (offer) =>
          offer.creatorIdentity.toHexString() === target.identityHex &&
          offer.status === "active",
      );
    });
    const kickOffer = rows(admin.connection.db.tradeOffer.iter()).find(
      (offer) =>
        offer.creatorIdentity.toHexString() === target.identityHex &&
        offer.status === "active",
    );
    if (!kickOffer) fail("Target's active offer is missing before kick.");
    const economyBeforeKick = economy(admin, target.identityHex);
    const profileBeforeKick = profile(admin, target.identityHex);
    const buildingBeforeKick = ownedBuildings(admin, target.identityHex)[0];

    await admin.connection.reducers.kickPlayer({
      playerIdentity: target.identity,
    });
    await Promise.all([
      waitFor("kicked player to become offline", () => {
        return !player(admin, target.identityHex).online;
      }),
      waitFor("target tabs to receive kicked state", () => {
        return (
          accessState(target).state === "kicked" &&
          accessState(targetTab!).state === "kicked"
        );
      }),
      waitFor("admin to receive kicked status", () => {
        return adminTargetAccess(admin, target.identityHex)?.state === "kicked";
      }),
      waitFor("kick offer to cancel", () => {
        return rows(admin.connection.db.tradeOffer.iter()).some(
          (offer) => offer.id === kickOffer.id && offer.status === "cancelled",
        );
      }),
    ]);

    const targetAccess = adminTargetAccess(admin, target.identityHex);
    if (
      !targetAccess?.kickedAt ||
      !targetAccess.kickedUntil ||
      !targetAccess.kickedBy
    ) {
      fail("Admin kick view omitted kick audit timestamps or actor.");
    }
    const observedKickDuration =
      targetAccess.kickedUntil.microsSinceUnixEpoch -
      targetAccess.kickedAt.microsSinceUnixEpoch;
    if (observedKickDuration !== kickDurationMicros) {
      fail(
        `Kick lock is ${observedKickDuration}us; expected ${kickDurationMicros}us.`,
      );
    }
    if (targetAccess.kickedBy.toHexString() !== admin.identityHex) {
      fail("Kick audit actor does not match the authorized admin identity.");
    }

    const inventoryAfterKick = inventory(admin, target.identityHex);
    if (
      inventoryAfterKick.materials !== kickInventoryWithEscrow.materials + 1 ||
      inventoryAfterKick.water !== kickInventoryWithEscrow.water ||
      inventoryAfterKick.tech !== kickInventoryWithEscrow.tech ||
      inventoryAfterKick.energy !== kickInventoryWithEscrow.energy ||
      inventoryAfterKick.supply !== kickInventoryWithEscrow.supply
    ) {
      fail("Admin kick did not refund exactly the escrowed resource.");
    }
    const economyAfterKick = economy(admin, target.identityHex);
    const profileAfterKick = profile(admin, target.identityHex);
    const buildingAfterKick = ownedBuildings(admin, target.identityHex)[0];
    if (
      economyAfterKick.credits !== economyBeforeKick.credits ||
      economyAfterKick.legacy !== economyBeforeKick.legacy ||
      economyAfterKick.reputation !== economyBeforeKick.reputation ||
      economyAfterKick.heat !== economyBeforeKick.heat ||
      profileAfterKick.role !== profileBeforeKick.role ||
      profileAfterKick.suitColor !== profileBeforeKick.suitColor ||
      profileAfterKick.crest !== profileBeforeKick.crest ||
      buildingAfterKick?.id !== buildingBeforeKick?.id ||
      buildingAfterKick?.kind !== buildingBeforeKick?.kind ||
      buildingAfterKick?.health !== buildingBeforeKick?.health
    ) {
      fail("Admin kick changed persistent operator progress.");
    }

    await expectReject(
      "kicked player immediate action",
      () =>
        target.connection.reducers.marketBuy({
          resource: "supply",
          amount: 1,
        }),
      ["join the world"],
    );
    await expectReject(
      "kicked player direct join",
      () =>
        target.connection.reducers.joinWorld({
          displayName: "MOD-TARGET-EDIT",
        }),
      ["removed", "re-enter"],
    );
    await expectReject(
      "kicked player explicit re-entry",
      () => targetTab!.connection.reducers.reenterWorld({}),
      ["removed", "re-enter"],
    );
    await expectReject(
      "duplicate kick",
      () => admin.connection.reducers.kickPlayer({ playerIdentity: target.identity }),
      ["already", "re-entry lock"],
    );

    targetReconnect = await connect(target.token);
    if (targetReconnect.identityHex !== target.identityHex) {
      fail("Kicked reconnect did not restore the same identity.");
    }
    if (accessState(targetReconnect).state !== "kicked") {
      fail("Kicked state was not authoritative after reconnect.");
    }
    await expectReject(
      "reconnected kicked player re-entry",
      () => targetReconnect!.connection.reducers.reenterWorld({}),
      ["removed", "re-enter"],
    );

    await stranger.connection.reducers.joinWorld({ displayName: "MOD-STRANGER" });
    await waitFor("stranger to consume released kick slot", () => {
      return onlineCount(admin) === 10;
    });

    await admin.connection.reducers.lockAdmin({});
    await waitFor("admin grant revocation", () => !adminAccess(admin).authorized);
    const stillOnlineFiller = fillers.find((client, index) => {
      return index > 0 && player(admin, client.identityHex).online;
    });
    if (!stillOnlineFiller) fail("No online filler remained for revoked-admin test.");
    await expectReject(
      "revoked admin kick",
      () =>
        admin.connection.reducers.kickPlayer({
          playerIdentity: stillOnlineFiller.identity,
        }),
      ["unlock", "admin"],
    );
    if (!player(admin, stillOnlineFiller.identityHex).online) {
      fail("Revoked admin changed a player's online state.");
    }

    console.log(
      JSON.stringify(
        {
          result: "PASS",
          host,
          database,
          voluntaryLeave: {
            multiTabStateReplicated: true,
            immediateActionsDenied: true,
            activeOfferCancelledAndRefunded: true,
            capacityReleasedWithoutSocketClose: true,
            explicitSameIdentityReentry: true,
            dataPreserved: true,
          },
          adminKick: {
            unauthorizedRejected: true,
            selfKickRejected: true,
            unknownPlayerRejected: true,
            duplicateKickRejected: true,
            exactLockMinutes: Number(observedKickDuration / 60_000_000n),
            immediateActionsDenied: true,
            directAndExplicitReentryDenied: true,
            reconnectCannotBypassLock: true,
            activeOfferCancelledAndRefunded: true,
            capacityReleasedWithoutSocketClose: true,
            dataPreserved: true,
            revokedAdminRejected: true,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    targetTab?.connection.disconnect();
    targetReconnect?.connection.disconnect();
    waiter?.connection.disconnect();
    stranger?.connection.disconnect();
    for (const client of clients) client.connection.disconnect();
  }
}

main().catch((error) => {
  console.error(errorText(error));
  process.exitCode = 1;
});
