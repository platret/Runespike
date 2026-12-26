import { createServer } from "node:https";
import { parseArgs } from "node:util";
import { demoAllGameData } from "../src/dev/fixture";
import { SCENARIOS, scenarioPayload, type ScenarioName } from "../src/dev/scenarios";
import { selfSignedCert } from "./mock-cert";

const { values } = parseArgs({
  options: {
    "end-after": { type: "string" },
    loading: { type: "string", default: "0" },
    result: { type: "string", default: "Win" },
    scenario: { type: "string", default: "enemy-buys" },
    list: { type: "boolean", default: false },
    port: { type: "string", default: "2999" },
  },
});

if (values.list) {
  for (const [name, { title }] of Object.entries(SCENARIOS)) console.log(`${name.padEnd(14)} ${title}`);
  console.log(`${"aram".padEnd(14)} ARAM: Mayhem sample game`);
  process.exit(0);
}
const scenario = values.scenario!;
if (scenario !== "aram" && !(scenario in SCENARIOS)) {
  console.error(`Unknown scenario "${scenario}". Use --list to see them.`);
  process.exit(1);
}

const loadingFor = Number(values.loading);
const started = Date.now() + loadingFor * 1000;
const endAfter = values["end-after"] ? Number(values["end-after"]) : undefined;

function payload(elapsed: number): Record<string, any> {
  if (scenario !== "aram") return scenarioPayload(scenario as ScenarioName, elapsed) as Record<string, any>;
  const body = structuredClone(demoAllGameData()) as Record<string, any>;
  body.gameData.gameTime += elapsed;
  body.activePlayer.currentGold = Math.round(body.activePlayer.currentGold + elapsed * 4.5);
  return body;
}

const server = createServer(selfSignedCert("127.0.0.1"), (req, res) => {
  const elapsed = (Date.now() - started) / 1000;
  if (endAfter !== undefined && elapsed > endAfter + 10) {
    res.writeHead(404).end();
    return;
  }
  if (req.url?.startsWith("/liveclientdata/allgamedata")) {
    const body = payload(Math.max(0, elapsed));
    if (elapsed < 0) {
      body.activePlayer = { error: "no active player yet" };
      body.gameData.gameTime = 0;
    }
    if (endAfter !== undefined && elapsed > endAfter) {
      body.events = { Events: [...(body.events?.Events ?? []), { EventID: 99, EventName: "GameEnd", EventTime: body.gameData?.gameTime ?? 0, Result: values.result }] };
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    return;
  }
  res.writeHead(404).end();
});

server.listen(Number(values.port), "127.0.0.1", () => {
  console.log(`Scenario: ${scenario}`);
  console.log(`Mock Live Client API on https://127.0.0.1:${values.port}/liveclientdata/allgamedata`);
  if (endAfter !== undefined) console.log(`Game ends (${values.result}) after ${endAfter}s`);
});
