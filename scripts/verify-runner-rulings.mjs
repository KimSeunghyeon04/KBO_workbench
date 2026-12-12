import console from "node:console";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { URL, pathToFileURL } from "node:url";
import { Pool } from "pg";
import { EXPECTED_MIGRATION_VERSION } from "../apps/server/dist/config.js";

const fromServer = createRequire(new URL("../apps/server/package.json", import.meta.url));
const workspacePackage = (name) => import(pathToFileURL(fromServer.resolve(name)).href);
const { GameRevisionStore, readImmutableSourceBundle } = await workspacePackage("@kbo/persistence");
const { compileStagingGameDocumentV2 } = await workspacePackage("@kbo/game-core");
const { applyCorrectionCommand } = await workspacePackage("@kbo/correction");
const { buildNaverRunnerRulingCorrections } = await workspacePackage("@kbo/collection");

// The script accepts only a full id for a disposable local copy. No external DSN or workspace writes.
const [id, year, mode] = process.argv.slice(2);
assert.match(id, /^[0-9a-f]{64}$/);
assert.match(year, /^\d{4}$/);
assert.ok(["check", "apply-copy"].includes(mode));
const [instance] = JSON.parse(
  execFileSync("docker", ["inspect", "--type", "container", id], { encoding: "utf8" }),
);
assert.equal(instance.Id, id);
assert.equal(instance.Config.Labels["kbo.task"], "steal-audit");
assert.match(instance.Name, /^\/kbo-sb-[0-9a-f]+$/);
const ports = instance.NetworkSettings.Ports["5432/tcp"];
assert.equal(ports.length, 1);
assert.equal(ports[0].HostIp, "127.0.0.1");
const dir = path.join("analysis", "validation", instance.Name.slice(1), year, mode);
await mkdir(dir, { recursive: true });
const database = new Pool({
  host: "127.0.0.1",
  port: Number(ports[0].HostPort),
  user: "kbo",
  database: "kbo",
  max: 3,
  options: mode === "check" ? "-c default_transaction_read_only=on" : "",
});
const store = new GameRevisionStore(database, EXPECTED_MIGRATION_VERSION);
const query = `SELECT g.game_id,g.revision,g.document_hash,g.projection_hash,g.source_bundle_hash,
  COALESCE(sum(f.stolen_bases),0)::int sb, COALESCE(sum(f.caught_stealing),0)::int cs
  FROM analytics.current_analysis_games g LEFT JOIN baseball.baserunner_game_facts f USING(game_id,revision)
  WHERE g.season=$1 AND g.competition='regular'
  GROUP BY 1,2,3,4,5 ORDER BY 1`;

function checkBoxscore(record, lines) {
  const players = new Map();
  let sb = 0,
    cs = 0;
  for (const side of ["away", "home"]) {
    const box = record.battersBoxscore;
    const rows = box[side];
    const total = rows.reduce((sum, row) => {
      assert.ok(Number.isSafeInteger(row.sb) && row.sb >= 0);
      return sum + row.sb;
    }, 0);
    const team = box[side + "Total"].sb;
    if (team !== undefined) assert.equal(total, team);
    sb += total;
    for (const row of rows)
      if (Number(row.sb) > 0) players.set(String(row.playerCode), Number(row.sb));
  }
  // A player suffix counts occurrences. A repeated inning may be listed only once.
  for (const { how, result } of record.etcRecords) {
    if (how !== "도루자") continue;
    const entries = [...result.matchAll(/([^\s()]+)\(([\d ]+)회\)/g)];
    assert.equal(entries.map((m) => m[0]).join(" "), result.trim());
    for (const entry of entries) {
      const count = Number(entry[1].match(/\d+$/)?.[0] ?? 1);
      assert.ok(count >= entry[2].trim().split(/\s+/).length);
      cs += count;
    }
  }
  const compiled = new Map(
    lines.filter((l) => l.stolenBases).map((l) => [l.playerId, l.stolenBases]),
  );
  assert.deepEqual(compiled, players);
  const actual = {
    sb: lines.reduce((n, l) => n + l.stolenBases, 0),
    cs: lines.reduce((n, l) => n + l.caughtStealing, 0),
  };
  assert.deepEqual(actual, { sb, cs });
  return actual;
}

function physical(replay) {
  const copy = globalThis.structuredClone(replay);
  for (const play of copy.plays) for (const movement of play.movements) delete movement.reason;
  for (const line of copy.baserunnerLines) {
    delete line.stolenBases;
    delete line.caughtStealing;
  }
  return copy;
}
async function calculate(game) {
  const { game_id: gameId, revision, source_bundle_hash: hash } = game;
  const original = await store.loadCorrectionDraft(gameId, revision);
  const bundle = await readImmutableSourceBundle(".data", Number(year), gameId, hash);
  const { replacements, conflicts } = buildNaverRunnerRulingCorrections(original, bundle);
  assert.deepEqual(conflicts, []);
  const before = compileStagingGameDocumentV2(original);
  const changes = replacements.map((event) => {
    const old = original.events[event.sequence];
    const { context, ...movement } = event.payload;
    return {
      eventId: event.identity.eventId,
      sequence: event.sequence,
      source: event.identity,
      text: event.relayText,
      ...movement,
      before: old.payload.context,
      after: context,
    };
  });
  const { document, replay } = changes.length
    ? applyCorrectionCommand(original, {
        kind: "correction_batch",
        commandId: "runner-rulings",
        commands: replacements.map((event) => ({
          kind: "replace_event",
          commandId: "runner-" + event.sequence,
          eventId: event.identity.eventId,
          event,
        })),
      })
    : { document: original, replay: before };
  assert.deepEqual(
    replay.findings.filter((f) => f.severity === "blocking"),
    [],
  );
  if (changes.length) {
    assert.deepEqual(physical(replay), physical(before));
    assert.deepEqual(buildNaverRunnerRulingCorrections(document, bundle), {
      replacements: [],
      conflicts: [],
    });
  }
  const expected = checkBoxscore(bundle.payloads.record.result.recordData, replay.baserunnerLines);
  const result = { ...game, expected, changes };
  if (changes.length && mode === "apply-copy") {
    const added = await store.importRevision(document, { fromIndependentSealedDraft: true });
    assert.equal(added.revision, revision + 1);
    const stored = await store.loadCompiled(gameId, added.revision);
    assert.equal(stored.documentHash, added.documentHash);
    assert.equal(stored.projectionHash, added.projectionHash);
    assert.deepEqual(stored.replay.baserunnerLines, replay.baserunnerLines);
    assert.equal((await store.loadCompiled(gameId, revision)).projectionHash, game.projection_hash);
    result.sealed = added;
  }
  return result;
}
try {
  const games = (await database.query(query, [year])).rows;
  assert.ok(games.length);
  const reports = [],
    issues = [];
  let offset = 0;
  async function work() {
    while (offset < games.length) {
      const game = games[offset++];
      try {
        const result = await calculate(game);
        reports.push(result);
        await writeFile(path.join(dir, game.game_id + ".json"), JSON.stringify(result, null, 2));
      } catch (error) {
        issues.push({ gameId: game.game_id, message: error.message, stack: error.stack });
        if (issues.length <= 3) console.error(game.game_id, error.message.slice(0, 400));
      }
      const done = reports.length + issues.length;
      if (done % 30 === 0 || done === games.length)
        console.log({ done, total: games.length, errors: issues.length });
    }
  }
  await Promise.all(Array.from({ length: 3 }, () => work()));
  reports.sort((a, b) => a.game_id.localeCompare(b.game_id));
  const after = (await database.query(query, [year])).rows;
  const summary = {
    season: year,
    mode,
    games: games.length,
    verified: reports.length,
    issues,
    changedGames: reports.filter((r) => r.changes.length).length,
    changes: reports.reduce((n, r) => n + r.changes.length, 0),
    original: totals(games),
    calculated: totals(reports.map((r) => r.expected)),
    database: totals(after),
  };
  await writeFile(path.join(dir, "summary.json"), JSON.stringify(summary, null, 2));
  console.log({ ...summary, issues: issues.length });
  assert.equal(issues.length, 0);
  if (mode === "apply-copy") {
    assert.equal(games.length, after.length);
    for (const [i, r] of reports.entries()) {
      const stored = after[i];
      assert.equal(stored.game_id, r.game_id);
      assert.equal(stored.revision, r.sealed?.revision ?? r.revision);
      assert.equal(stored.document_hash, r.sealed?.documentHash ?? r.document_hash);
      assert.equal(stored.projection_hash, r.sealed?.projectionHash ?? r.projection_hash);
      assert.equal(stored.source_bundle_hash, r.source_bundle_hash);
      assert.equal(stored.sb, r.expected.sb);
      assert.equal(stored.cs, r.expected.cs);
    }
  }
} finally {
  await database.end();
}
function totals(rows) {
  return { sb: rows.reduce((n, r) => n + r.sb, 0), cs: rows.reduce((n, r) => n + r.cs, 0) };
}
