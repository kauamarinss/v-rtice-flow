import type { IVerticeApiClient } from "@/types/verticeApi";
import { MockVerticeApiClient } from "./mockVerticeApiClient";

/** VITE_USE_MOCK_API=true por padrão. Um cliente HTTP real para o FastAPI entra numa etapa futura. */
export const isMockMode = import.meta.env["VITE_USE_MOCK_API"] !== "false";

const defaultMockLatencyMs = import.meta.env.MODE === "test" ? 0 : 120;

let client: IVerticeApiClient | null = null;
export function getApiClient(): IVerticeApiClient {
  client ??= new MockVerticeApiClient(defaultMockLatencyMs);
  return client;
}
