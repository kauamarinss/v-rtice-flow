import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const SERVER_ENTRY = path.resolve(process.cwd(), ".output", "server", "index.mjs");
const TARGET_PATHS = ["/login", "/inbox"];
const REQUIRED_HEADERS = ["content-security-policy", "x-content-type-options"];

async function main() {
  if (!existsSync(SERVER_ENTRY)) {
    console.error(
      `[check:ssr-headers] Arquivo SSR nao encontrado: ${SERVER_ENTRY}. Execute "bun run build" antes.`,
    );
    process.exit(1);
  }

  const mod = await import(pathToFileURL(SERVER_ENTRY).href);
  const handler = mod.default;

  if (!handler || typeof handler.fetch !== "function") {
    console.error("[check:ssr-headers] Exportacao padrao de .output/server/index.mjs sem fetch().");
    process.exit(1);
  }

  let hasFailure = false;

  for (const routePath of TARGET_PATHS) {
    const response = await handler.fetch(
      new Request(`http://localhost${routePath}`),
      {},
      {
        waitUntil() {},
        passThroughOnException() {},
      },
    );

    console.log(`\n[check:ssr-headers] GET ${routePath} -> ${response.status}`);
    const entries = [...response.headers.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [name, value] of entries) {
      console.log(`  ${name}: ${value}`);
    }

    for (const required of REQUIRED_HEADERS) {
      if (!response.headers.get(required)) {
        console.error(
          `[check:ssr-headers] FALHA em ${routePath}: cabecalho obrigatorio ausente: ${required}`,
        );
        hasFailure = true;
      }
    }
  }

  if (hasFailure) {
    process.exit(1);
  }

  console.log("\n[check:ssr-headers] OK: cabecalhos de seguranca presentes em todas as rotas.");
}

main().catch((error) => {
  console.error("[check:ssr-headers] Erro inesperado:", error);
  process.exit(1);
});
