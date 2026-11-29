export type LogLine = Record<string, unknown>;

/** Parses newline-delimited JSON log output; blank lines are skipped, malformed lines throw. */
export function parseLogLines(text: string): LogLine[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      try {
        return JSON.parse(line) as LogLine;
      } catch {
        throw new Error(`log line is not valid JSON: ${line.slice(0, 200)}`);
      }
    });
}
