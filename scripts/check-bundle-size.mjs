import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { gzipSync } from "node:zlib";

const ASSETS_DIR = path.resolve(process.cwd(), ".output", "public", "assets");

function parseMaxKb(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === undefined) continue;

    if (arg.startsWith("--max-kb=")) {
      const rawValue = arg.slice("--max-kb=".length);
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Valor invalido para --max-kb: "${rawValue}". Informe um numero > 0.`);
      }
      return parsed;
    }

    if (arg === "--max-kb") {
      const rawValue = argv[i + 1];
      const parsed = Number(rawValue);
      if (rawValue === undefined || !Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(
          `Valor invalido para --max-kb: "${rawValue ?? ""}". Informe um numero > 0.`,
        );
      }
      return parsed;
    }
  }

  return null;
}

function formatKb(bytes) {
  return (bytes / 1024).toFixed(2);
}

function main() {
  let maxKb = null;
  try {
    maxKb = parseMaxKb(process.argv.slice(2));
  } catch (error) {
    console.error(`[check:bundle] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  if (!existsSync(ASSETS_DIR)) {
    console.error(
      `[check:bundle] Diretorio nao encontrado: ${ASSETS_DIR}. Execute "bun run build" antes.`,
    );
    process.exit(1);
  }

  const entries = readdirSync(ASSETS_DIR)
    .filter((name) => name.endsWith(".js"))
    .map((name) => {
      const filePath = path.join(ASSETS_DIR, name);
      if (!statSync(filePath).isFile()) {
        return null;
      }
      const buffer = readFileSync(filePath);
      const gzipBytes = gzipSync(buffer, { level: 9 }).byteLength;
      return {
        name,
        rawBytes: buffer.byteLength,
        rawKb: buffer.byteLength / 1024,
        gzipBytes,
        gzipKb: gzipBytes / 1024,
      };
    })
    .filter((item) => item !== null)
    .sort((a, b) => b.rawBytes - a.rawBytes);

  if (entries.length === 0) {
    console.error(`[check:bundle] Nenhum arquivo .js encontrado em ${ASSETS_DIR}.`);
    process.exit(1);
  }

  const nameWidth = Math.max("Arquivo".length, ...entries.map((entry) => entry.name.length));
  const rawWidth = Math.max(
    "Tamanho (kB)".length,
    ...entries.map((entry) => `${formatKb(entry.rawBytes)} kB`.length),
  );
  const gzipWidth = Math.max(
    "Gzip (kB)".length,
    ...entries.map((entry) => `${formatKb(entry.gzipBytes)} kB`.length),
  );

  const header = `${"Arquivo".padEnd(nameWidth)} | ${"Tamanho (kB)".padStart(rawWidth)} | ${"Gzip (kB)".padStart(gzipWidth)}`;
  const separator = `${"-".repeat(nameWidth)}-+-${"-".repeat(rawWidth)}-+-${"-".repeat(gzipWidth)}`;

  console.log(
    `\n[check:bundle] Relatorio de chunks JS em ${path.relative(process.cwd(), ASSETS_DIR)}\n`,
  );
  console.log(header);
  console.log(separator);

  let totalRawBytes = 0;
  let totalGzipBytes = 0;
  for (const entry of entries) {
    totalRawBytes += entry.rawBytes;
    totalGzipBytes += entry.gzipBytes;
    console.log(
      `${entry.name.padEnd(nameWidth)} | ${`${formatKb(entry.rawBytes)} kB`.padStart(rawWidth)} | ${`${formatKb(entry.gzipBytes)} kB`.padStart(gzipWidth)}`,
    );
  }

  console.log(separator);
  console.log(
    `${`Total (${entries.length} arquivos)`.padEnd(nameWidth)} | ${`${formatKb(totalRawBytes)} kB`.padStart(rawWidth)} | ${`${formatKb(totalGzipBytes)} kB`.padStart(gzipWidth)}`,
  );
  console.log("");

  if (maxKb !== null) {
    const offenders = entries.filter((entry) => entry.rawKb > maxKb);
    if (offenders.length > 0) {
      console.error(
        `[check:bundle] FALHA: ${offenders.length} chunk(s) excederam o limite de ${maxKb.toFixed(2)} kB:`,
      );
      for (const offender of offenders) {
        console.error(
          `  - ${offender.name}: ${formatKb(offender.rawBytes)} kB (gzip ${formatKb(offender.gzipBytes)} kB)`,
        );
      }
      process.exit(1);
    }

    console.log(
      `[check:bundle] OK: todos os ${entries.length} chunks estao dentro do limite de ${maxKb.toFixed(2)} kB.`,
    );
  }
}

main();
