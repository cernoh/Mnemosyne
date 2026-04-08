import { spawn } from "child_process";
import type { Result, KratosMemory } from "./types.js";

interface KratosSaveOptions {
  text: string;
  tags?: string[];
  importance?: number;
  global?: boolean;
}

interface KratosSearchOptions {
  query: string;
  limit?: number;
  tags?: string[];
  global?: boolean;
}

interface KratosSearchResult {
  id: string;
  text: string;
  tags?: string[];
  importance?: number;
  created_at?: string;
  score?: number;
}

export async function kratosSave(
  options: KratosSaveOptions
): Promise<Result<string>> {
  const args = ["kratos-memory", "save"];

  if (options.importance) {
    args.push("--importance", String(options.importance));
  }

  if (options.tags && options.tags.length > 0) {
    args.push("--tags", options.tags.join(","));
  }

  if (options.global) {
    args.push("--global");
  }

  args.push(options.text);

  try {
    const result = await execKratos(args);
    const match = result.match(/mem_[a-f0-9_]+/);
    if (!match) {
      return { ok: false, error: new Error("Failed to parse memory ID") };
    }
    return { ok: true, value: match[0] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function kratosSearch(
  options: KratosSearchOptions
): Promise<Result<KratosSearchResult[]>> {
  const args = ["kratos-memory", "search"];

  args.push(options.query);

  if (options.limit) {
    args.push("--limit", String(options.limit));
  }

  if (options.tags && options.tags.length > 0) {
    args.push("--tags", options.tags.join(","));
  }

  if (options.global) {
    args.push("--global");
  }

  args.push("--json");

  try {
    const result = await execKratos(args);
    const parsed = JSON.parse(result) as
      | KratosSearchResult[]
      | { results?: KratosSearchResult[]; memories?: KratosSearchResult[] };

    if (Array.isArray(parsed)) {
      return { ok: true, value: parsed };
    }

    if (Array.isArray(parsed.results)) {
      return { ok: true, value: parsed.results };
    }

    if (Array.isArray(parsed.memories)) {
      return { ok: true, value: parsed.memories };
    }

    return { ok: true, value: [] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function kratosGet(
  memoryId: string,
  global?: boolean
): Promise<Result<KratosSearchResult>> {
  const args = ["kratos-memory", "get", memoryId];

  if (global) {
    args.push("--global");
  }

  args.push("--json");

  try {
    const result = await execKratos(args);
    const parsed = JSON.parse(result);
    return { ok: true, value: parsed };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function kratosUpdate(
  memoryId: string,
  text: string,
  global?: boolean
): Promise<Result<void>> {
  const args = ["kratos-memory", "update", memoryId, text];

  if (global) {
    args.push("--global");
  }

  try {
    await execKratos(args);
    return { ok: true, value: undefined };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function kratosRecent(
  limit: number = 20,
  global?: boolean
): Promise<Result<KratosSearchResult[]>> {
  const args = ["kratos-memory", "recent", "--limit", String(limit)];

  if (global) {
    args.push("--global");
  }

  args.push("--json");

  try {
    const result = await execKratos(args);
    const parsed = JSON.parse(result) as
      | KratosSearchResult[]
      | { memories?: KratosSearchResult[]; results?: KratosSearchResult[] };

    if (Array.isArray(parsed)) {
      return { ok: true, value: parsed };
    }

    if (Array.isArray(parsed.memories)) {
      return { ok: true, value: parsed.memories };
    }

    if (Array.isArray(parsed.results)) {
      return { ok: true, value: parsed.results };
    }

    return { ok: true, value: [] };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export async function kratosForget(
  memoryId: string,
  global?: boolean
): Promise<Result<void>> {
  const args = ["kratos-memory", "forget", memoryId];

  if (global) {
    args.push("--global");
  }

  try {
    await execKratos(args);
    return { ok: true, value: undefined };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

function execKratos(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn("npx", args, {
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout?.on("data", (data) => {
      stdout += data.toString();
    });

    proc.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`kratos-memory failed: ${stderr || stdout}`));
      } else {
        resolve(stdout.trim());
      }
    });

    proc.on("error", (err) => {
      reject(err);
    });
  });
}
