import { encode } from "@toon-format/toon";
import { SendgridError } from "@sendgrid-toolkit/sdk-ma";
import { resolveConfiguredOutput } from "@sendgrid-toolkit/sdk/node";

/**
 * Output formats:
 * - text  — human-readable, per-command layout (default)
 * - json  — pretty JSON, for integrations
 * - toon  — Token-Oriented Object Notation, for coding agents
 */
export const OUTPUT_FORMATS = ["text", "json", "toon", "csv"] as const;
export type OutputFormat = (typeof OUTPUT_FORMATS)[number];

export interface FormatFlags {
  readonly format?: OutputFormat;
  readonly text?: boolean;
  readonly json?: boolean;
  readonly toon?: boolean;
  readonly csv?: boolean;
}

export function isOutputFormat(value: unknown): value is OutputFormat {
  return typeof value === "string" && (OUTPUT_FORMATS as readonly string[]).includes(value);
}

/**
 * Precedence: --format <f> and the --text/--json/--toon shortcuts (mutually
 * exclusive), then SENDGRID_OUTPUT, then "text".
 */
export function resolveFormat(
  flags: FormatFlags,
  env: Record<string, string | undefined> = process.env,
): OutputFormat {
  const picked = new Set<OutputFormat>();
  if (flags.format) picked.add(flags.format);
  for (const f of OUTPUT_FORMATS) if (flags[f]) picked.add(f);

  if (picked.size > 1) {
    throw new SendgridError({
      code: "E_VALIDATION",
      message: `Only one output format may be set (got: ${[...picked].join(", ")})`,
      validValues: OUTPUT_FORMATS,
      hint: "Use --format <text|json|toon>, or exactly one of --text / --json / --toon",
    });
  }
  const fromFlags = [...picked][0];
  if (fromFlags) return fromFlags;

  const fromEnv = resolveConfiguredOutput({
    env,
    ...(env === process.env ? {} : { cwd: "/__sendgrid_no_dotenv__", configFile: null }),
  })?.toLowerCase();
  if (fromEnv) {
    if (!isOutputFormat(fromEnv)) {
      throw new SendgridError({
        code: "E_CONFIG",
        message: "SENDGRID_OUTPUT has an unknown format",
        got: fromEnv,
        validValues: OUTPUT_FORMATS,
      });
    }
    return fromEnv;
  }
  return "text";
}

export interface Renderers {
  /** Human layout. Required because text is the default format. */
  text: () => string;
  csv?: () => string;
}

export function renderOutput(data: unknown, format: OutputFormat, renderers: Renderers): string {
  switch (format) {
    case "csv":
      return renderers.csv ? renderers.csv() : renderCsv(data);
    case "json":
      return JSON.stringify(data, null, 2);
    case "toon":
      return encode(data);
    case "text":
      return renderers.text();
  }
}

/** Resolve format, render, and write to stdout. */
export function emit(data: unknown, flags: FormatFlags, renderers: Renderers): void {
  const output = renderOutput(data, resolveFormat(flags), renderers);
  process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
}

function renderCsv(data: unknown): string {
  const rows = Array.isArray(data) ? data : [data];
  const records: Record<string, unknown>[] = rows.map((value) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : { value },
  );
  const keys = [...new Set(records.flatMap((row) => Object.keys(row)))];
  const cell = (value: unknown) => {
    const text =
      value === undefined || value === null
        ? ""
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [
    keys.map(cell).join(","),
    ...records.map((row) => keys.map((key) => cell(row[key])).join(",")),
  ].join("\n");
}
