import { connectAsync } from "mqtt";
import { ingestionRequest, parseReading } from "./telemetry";

const apiKey = process.env.TELEMETRY_API_KEY;
if (!apiKey) throw new Error("TELEMETRY_API_KEY is required. Run bun run simulation:start from the repository root.");
const endpoint = `${(process.env.API_URL ?? "http://localhost:3000").replace(/\/$/, "")}`;
const client = await connectAsync(process.env.MQTT_URL ?? "mqtt://localhost:1883", {
  clientId: "mission-telemetry-bridge",
  clean: false,
  reconnectPeriod: 1000,
});
client.on("error", (error) => console.error("MQTT bridge error:", error.message));

// MQTT.js waits for this callback before acknowledging QoS 1 messages.
// Retry API outages without accumulating an unbounded application queue.
client.handleMessage = (packet, done) => {
  let data;
  try {
    data = parseReading(packet.topic, packet.payload.toString());
  } catch (error) {
    console.error("Discarding invalid MQTT message:", String(error));
    done();
    return;
  }
  const request = ingestionRequest(data);
  void (async () => {
    while (!stopping) {
      try {
        const response = await fetch(`${endpoint}${request.path}`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": apiKey },
          body: JSON.stringify(request.body),
          signal: AbortSignal.timeout(10000),
        });
        await response.arrayBuffer();
        if (!response.ok) throw new Error(`Telemetry API returned ${response.status}`);
        console.log(`Forwarded ${data.source} ${data.metric} #${data.sequence}`);
        done();
        return;
      } catch (error) {
        console.error("Forward failed, retrying in 2 seconds:", String(error));
        await Bun.sleep(2000);
      }
    }
  })();
};
let stopping = false;
await client.subscribeAsync("missions/+/devices/+/telemetry", { qos: 1 });
console.log("MQTT bridge subscribed");
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    stopping = true;
    await client.endAsync(true);
    process.exit(0);
  });
}
