import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { buildErrorsFixture, serializeErrorsFixture } from "../src/domain/errorCatalog";
import {
  buildCompilerFixture,
  buildEngineScenariosFixture,
} from "../src/domain/engine/fixtures/compilerAndScenariosFixtures";
import {
  buildConditionsFixture,
  buildExpressionsFixture,
  serializeJsonFixture,
} from "../src/domain/engine/fixtures/expressionsAndConditionsFixtures";
import { buildNodeCatalogFixture } from "../src/domain/engine/fixtures/nodeCatalogFixture";
import {
  buildGovernanceFixture,
  serializeGovernanceFixture,
} from "../src/domain/governanceFixtures";
import {
  buildPermissionsFixture,
  serializePermissionsFixture,
} from "../src/domain/permissionsFixtures";
import { buildQuotasFixture, serializeQuotasFixture } from "../src/domain/quotasFixtures";
import { buildConnectorsCatalogFixture } from "../src/services/mock/connectorsCatalog";
import { buildTemplatesCatalogFixture } from "../src/services/mock/templates";

interface ContractFixtureExporter {
  filename: string;
  render: () => string;
}

/**
 * Registro extensível de fixtures de contrato exportadas para `docs/contract-fixtures/`.
 * Etapas futuras (ex.: validação de grafos, idempotência, políticas de senha/MFA/SSO)
 * acrescentam novos exportadores neste array sem alterar a estrutura do gerador.
 */
const CONTRACT_FIXTURE_EXPORTERS: readonly ContractFixtureExporter[] = [
  {
    filename: "permissions.json",
    render: () => serializePermissionsFixture(buildPermissionsFixture()),
  },
  {
    filename: "governance.json",
    render: () => serializeGovernanceFixture(buildGovernanceFixture()),
  },
  {
    filename: "errors.json",
    render: () => serializeErrorsFixture(buildErrorsFixture()),
  },
  {
    filename: "expressions.json",
    render: () => serializeJsonFixture(buildExpressionsFixture()),
  },
  {
    filename: "conditions.json",
    render: () => serializeJsonFixture(buildConditionsFixture()),
  },
  {
    filename: "compiler.json",
    render: () => serializeJsonFixture(buildCompilerFixture()),
  },
  {
    filename: "engine-scenarios.json",
    render: () => serializeJsonFixture(buildEngineScenariosFixture()),
  },
  {
    filename: "node-catalog.json",
    render: () => serializeJsonFixture(buildNodeCatalogFixture()),
  },
  {
    filename: "connectors.json",
    render: () => serializeJsonFixture(buildConnectorsCatalogFixture()),
  },
  {
    filename: "templates.json",
    render: () => serializeJsonFixture(buildTemplatesCatalogFixture()),
  },
  {
    filename: "quotas.json",
    render: () => serializeQuotasFixture(buildQuotasFixture()),
  },
];

const OUTPUT_DIR = path.resolve(process.cwd(), "docs", "contract-fixtures");

function main(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  for (const exporter of CONTRACT_FIXTURE_EXPORTERS) {
    const targetPath = path.join(OUTPUT_DIR, exporter.filename);
    const content = exporter.render();
    writeFileSync(targetPath, content, "utf8");
    console.log(
      `[contract:fixtures] Gerado ${path.relative(process.cwd(), targetPath)} (${Buffer.byteLength(content, "utf8")} bytes).`,
    );
  }
}

main();
