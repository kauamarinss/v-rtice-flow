# Contract Fixtures — Vértice Flow

Este diretório contém **vetores de teste determinísticos em JSON** gerados a partir das regras puras de domínio do frontend (`src/domain/*`, anotadas com `@migrate-to-backend`).

> **Regra de propriedade:** estes arquivos são gerados exclusivamente pelo frontend via `bun run contract:fixtures` e **consumidos pelo backend FastAPI** em seus testes de conformidade. O backend **nunca edita** os arquivos deste diretório; qualquer mudança de regra ocorre na fonte de verdade e é reexportada aqui.

## Como regenerar

```powershell
bun run contract:fixtures
```

Os testes do frontend (ex.: `src/domain/permissions.fixtures.test.ts`) garantem que os arquivos commitados neste diretório correspondem exatamente à saída do gerador e que todos os casos passam contra as funções de domínio.

## Arquivos publicados

### `permissions.json`

Exportado a partir de `src/domain/permissions.ts`, `src/lib/team.ts` e `src/lib/tenant.ts`.

| Campo | Tipo | Descrição |
| --- | --- | --- |
| `schema_version` | `string` | Versão do formato da fixture (`"1.0.0"`). |
| `permission_keys` | `string[]` | Lista canônica das 14 chaves de permissão (`ALL_PERMISSION_KEYS`). |
| `platform_roles` | `string[]` | Ordem oficial de papéis de plataforma (`super_admin`, `org_admin`, `manager`, `operator`). |
| `default_role_permissions` | `Record<PlatformRole, string[]>` | Permissões padrão por papel (`DEFAULT_ROLE_PERMISSIONS`). |
| `default_ceiling_cents` | `Record<PlatformRole, number \| null>` | Teto padrão de alçada financeira em centavos inteiros (`null` = ilimitado). |
| `resolve_cases` | `Array<{ id, description, input, expected }>` | Casos de teste end-to-end para `resolveEffectivePermissions` cobrindo fail-closed (sessão nula/anônima), `super_admin`, papéis de sistema/customizados, fallback estrito por `platform_role`, SoD e fronteiras de `FreezeWindowEntity`. Em `expected.permissions`, o `Set<PermissionKey>` é serializado como lista ordenada em ordem lexicográfica (code-point). |
