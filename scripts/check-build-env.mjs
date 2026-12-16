import process from "node:process";

const useMockApi = process.env.VITE_USE_MOCK_API;
const allowMockInProduction = process.env.VITE_ALLOW_MOCK_IN_PRODUCTION;

if (useMockApi !== "false" && allowMockInProduction !== "true") {
  console.error(
    [
      "[build:prod] Build de producao bloqueado: modo mock ativo sem autorizacao explicita.",
      "Configure VITE_USE_MOCK_API=false com VITE_API_BASE_URL para producao real,",
      "ou defina VITE_ALLOW_MOCK_IN_PRODUCTION=true apenas para publicar uma demonstracao publica.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log(
  useMockApi === "false"
    ? "[build:prod] OK: build de producao em modo HTTP (VITE_USE_MOCK_API=false)."
    : "[build:prod] OK: build de demonstracao autorizado (VITE_ALLOW_MOCK_IN_PRODUCTION=true).",
);
