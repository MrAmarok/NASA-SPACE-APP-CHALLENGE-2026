type LogLevel = "debug" | "info" | "warn" | "error";

const priorities: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const configuredLevel = (Bun.env.LOG_LEVEL ?? "info") as LogLevel;

export class Logger {
  constructor(
    private readonly service: string,
    private readonly minimumLevel: LogLevel = priorities[configuredLevel]
      ? configuredLevel
      : "info",
  ) {}

  public debug(message: string, context: Record<string, unknown> = {}) {
    this.write("debug", message, context);
  }

  public info(message: string, context: Record<string, unknown> = {}) {
    this.write("info", message, context);
  }

  public warn(message: string, context: Record<string, unknown> = {}) {
    this.write("warn", message, context);
  }

  public error(message: string, context: Record<string, unknown> = {}) {
    this.write("error", message, context);
  }

  private write(
    level: LogLevel,
    message: string,
    context: Record<string, unknown>,
  ) {
    if (priorities[level] < priorities[this.minimumLevel]) return;

    const record = {
      timestamp: new Date().toISOString(),
      level,
      service: this.service,
      message,
      ...context,
    };
    const output = JSON.stringify(record);

    if (level === "error") console.error(output);
    else if (level === "warn") console.warn(output);
    else console.log(output);
  }
}

export const logger = new Logger("nasa-monitoring-api");

export const errorDetails = (error: unknown) =>
  error instanceof Error
    ? { error: error.name, errorMessage: error.message }
    : { error: String(error) };
