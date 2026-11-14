export type EventSocket = {
  send(data: string): void;
};

export class TelemetryHub {
  private readonly sockets = new Set<EventSocket>();

  public subscribe(socket: EventSocket): () => void {
    this.sockets.add(socket);
    return () => this.sockets.delete(socket);
  }

  public broadcast(event: Record<string, unknown>): void {
    const payload = JSON.stringify(event);
    for (const socket of this.sockets) {
      try {
        socket.send(payload);
      } catch {
        this.sockets.delete(socket);
      }
    }
  }
}

export const telemetryHub = new TelemetryHub();
