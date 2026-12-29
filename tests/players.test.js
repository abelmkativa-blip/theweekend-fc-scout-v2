import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { onRequestGet, onRequestPost } from "../functions/api/players.js";
import { onRequestGet as onRequestHealthGet } from "../functions/api/health.js";

const migration = readFileSync(
  new URL("../migrations/0001_registration_numbers.sql", import.meta.url),
  "utf8"
);

class D1Statement {
  constructor(database, sql, values = []) {
    this.database = database;
    this.sql = sql;
    this.values = values;
  }

  bind(...values) {
    return new D1Statement(this.database, this.sql, values);
  }

  all() {
    return { results: this.database.prepare(this.sql).all(...this.values) };
  }

  first() {
    return this.database.prepare(this.sql).get(...this.values) ?? null;
  }

  run() {
    this.database.prepare(this.sql).run(...this.values);
    return { success: true };
  }
}

class D1Binding {
  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec(`
      CREATE TABLE players (
        id TEXT PRIMARY KEY NOT NULL,
        fc_scout_id TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        nationality TEXT,
        position TEXT
      );
      INSERT INTO players (id, fc_scout_id, full_name, nationality, position)
      VALUES ('legacy-player', 'FCS-LEGACY-ID', 'Legacy Player', 'Namibia', 'Forward');
    `);
    this.sqlite.exec(migration);
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN");
    try {
      const results = statements.map(statement => {
        const sqlStatement = this.sqlite.prepare(statement.sql);
        if (/^\s*SELECT\b/i.test(statement.sql)) {
          return { results: sqlStatement.all(...statement.values) };
        }
        sqlStatement.run(...statement.values);
        return { success: true };
      });
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  close() {
    this.sqlite.close();
  }
}

function requestContext(database, payload) {
  return {
    env: { DB: database },
    request: new Request("https://example.test/api/players", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })
  };
}

async function postPlayer(database, fullName) {
  return onRequestPost(requestContext(database, {
    full_name: fullName,
    nationality: "Namibia",
    position: "Forward"
  }));
}

test("migration preserves existing records and their FC SCOUT IDs", () => {
  const database = new D1Binding();
  try {
    const legacy = database.prepare(`
      SELECT id, fc_scout_id, registration_number
      FROM players
      WHERE id = ?
    `).bind("legacy-player").first();
    assert.equal(legacy.id, "legacy-player");
    assert.equal(legacy.fc_scout_id, "FCS-LEGACY-ID");
    assert.equal(legacy.registration_number, null);
  } finally {
    database.close();
  }
});

test("registration saves a player and returns the first six-digit number", async () => {
  const database = new D1Binding();
  try {
    const response = await postPlayer(database, "New Player");
    const result = await response.json();
    assert.equal(response.status, 201);
    assert.equal(result.player.registration_number, "000001");
    assert.match(result.player.fc_scout_id, /^FCS-/);

    const stored = database.prepare(`
      SELECT full_name, registration_number
      FROM players
      WHERE id = ?
    `).bind(result.player.id).first();
    assert.equal(stored.full_name, "New Player");
    assert.equal(stored.registration_number, "000001");
  } finally {
    database.close();
  }
});

test("GET returns old and new database registrations consistently", async () => {
  const database = new D1Binding();
  try {
    await postPlayer(database, "Registered Player");
    const response = await onRequestGet({ env: { DB: database } });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.success, true);
    assert.equal(result.count, 2);
    assert.equal(result.players.find(player => player.id === "legacy-player").fc_scout_id, "FCS-LEGACY-ID");
    assert.equal(result.players.find(player => player.full_name === "Registered Player").registration_number, "000001");
  } finally {
    database.close();
  }
});

test("simultaneous registrations receive unique sequential numbers", async () => {
  const database = new D1Binding();
  try {
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) => postPlayer(database, "Concurrent " + index))
    );
    const results = await Promise.all(responses.map(response => response.json()));
    assert.ok(results.every(result => result.success));
    assert.deepEqual(
      results.map(result => result.player.registration_number).sort(),
      Array.from({ length: 20 }, (_, index) => String(index + 1).padStart(6, "0"))
    );
    assert.throws(() => database.prepare(`
      UPDATE players SET registration_number = ? WHERE id = ?
    `).bind("000001", "legacy-player").run(), /UNIQUE constraint failed/);
  } finally {
    database.close();
  }
});

test("registration rejects malformed or invalid player input", async () => {
  const database = new D1Binding();
  try {
    const response = await onRequestPost({
      env: { DB: database },
      request: new Request("https://example.test/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{"
      })
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);

    const missingName = await postPlayer(database, "");
    assert.equal(missingName.status, 400);
  } finally {
    database.close();
  }
});

test("health endpoint reports only successful D1 checks as connected", async () => {
  const database = new D1Binding();
  try {
    const connected = await onRequestHealthGet({ env: { DB: database } });
    assert.equal(connected.status, 200);
    assert.equal((await connected.json()).database, "connected");

    const disconnected = await onRequestHealthGet({
      env: { DB: { prepare: () => ({ first: async () => null }) } }
    });
    assert.equal(disconnected.status, 503);
    assert.equal((await disconnected.json()).database, "disconnected");
  } finally {
    database.close();
  }
});
