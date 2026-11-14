import { connect } from "mqtt";
import { deliveryOutcome, ingestionRequest, parseReading } from "./telemetry";

const apiKey = process.env.TELEMETRY_API_KEY;
if (!apiKey) throw new Error("TELEMETRY_API_KEY is required. Run bun run simulation:start from the repository root.");
const endpoint = (process.env.API_URL ?? "http://localhost:3001").replace(/\/$/, "");
let stopping = false;
const client = connect(process.env.MQTT_URL ?? "mqtt://localhost:1883", {
  clientId: "mission-telemetry-bridge",
  clean: false,
  reconnectPeriod: 1000,
});
client.on("error", (error) => console.error("MQTT bridge error:", error.message));

// Set before the first CONNACK so messages queued in the persistent session are
// not acknowledged unprocessed. MQTT.js waits for `done` before acknowledging a
// QoS 1 message and handling the next one: API outages are retried without an
// unbounded application queue.
client.handleMessage = (packet, done) => {
  let data: ReturnType<typeof parseReading>;
  try {
    data = parseReading(packet.topic, packet.payload.toString());
  } catch (error) {
    console.error("Discarding invalid MQTT message:", String(error));
    done();
    return;
  }
  const request = ingestionRequest(data);
  const label = `${data.source} ${data.metric} #${data.sequence}${request.path === "/health-observations" ? ` for ${request.body.astronautId}` : ""}`;
  void (async () => {
    while (!stopping) {
      try {
        const response = await fetch(`${endpoint}${request.path}`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify(request.body),
          signal: AbortSignal.timeout(10000),
        });
        const text = await response.text();
        const outcome = deliveryOutcome(response.status);
        if (outcome === "retry") throw new Error(`API returned ${response.status} on ${request.path}`);
        if (outcome === "discard") {
          console.error(`Discarding ${label}: ${request.path} returned ${response.status} ${text.slice(0, 300)}`);
        } else {
          console.log(`Forwarded ${label} to ${request.path}`);
        }
        done();
        return;
      } catch (error) {
        console.error("Forward failed, retrying in 2 seconds:", String(error));
        await Bun.sleep(2000);
      }
    }
  })();
};

await new Promise<void>((resolve) => client.once("connect", () => resolve()));
await client.subscribeAsync("missions/+/devices/+/telemetry", { qos: 1 });
console.log(`MQTT bridge subscribed, forwarding to ${endpoint}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    stopping = true;
    await client.endAsync(true);
    process.exit(0);
  });
}
