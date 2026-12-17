import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  buildOpenApiDocument,
  serializeOpenApiDocument,
} from "../src/services/openapi/buildOpenApiDocument";

const OUTPUT_PATH = path.resolve(process.cwd(), "docs", "openapi", "vertice-v1.openapi.json");

function main(): void {
  const document = buildOpenApiDocument();
  const serialized = serializeOpenApiDocument(document);

  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, serialized, "utf8");

  const pathCount = Object.keys(document.paths).length;
  const schemaCount = Object.keys(document.components.schemas).length;
  let operationCount = 0;
  for (const pathItem of Object.values(document.paths)) {
    operationCount += Object.keys(pathItem).length;
  }

  console.log(
    `[openapi:generate] Gerado ${path.relative(process.cwd(), OUTPUT_PATH)} (${operationCount} operações em ${pathCount} paths, ${schemaCount} schemas).`,
  );
}

main();
