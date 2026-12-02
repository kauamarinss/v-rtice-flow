/**
 * Re-exporta utilitários do seed multi-tenant modularizado em `src/services/mock/*`.
 * Mantido por compatibilidade com importações da Fase 1.
 */
export {
  DEMO_REFERENCE_AT,
  buildAntiRuptureCurveAGraph,
  buildThreeWayMatchGraph,
  createActivity,
  createSeedStore,
  syncWorkflowGraphCounts,
} from "./mock/seed";
export type { MockStore, ScopedOrgStore } from "./mock/store";
