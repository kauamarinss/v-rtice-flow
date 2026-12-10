# Vértice Flow

Plataforma SaaS B2B para desenhar, simular, governar e operar automações híbridas (etapas determinísticas + agentes de IA), integrações corporativas e aprovações humanas com isolamento multi-tenant e trilha de auditoria.

> **Importante:** este repositório contém **apenas o frontend** da Vértice Flow, executando por padrão com **mocks locais** (`localStorage`). O backend real (**FastAPI + PostgreSQL**) é um projeto separado que implementará o contrato documentado em [`docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`](docs/20-CONTRATO-ENDPOINTS-FASTAPI.md).

---

## Sumário

- [Visão geral](#visão-geral)
- [Como rodar localmente (PowerShell)](#como-rodar-localmente-powershell)
- [Modo mock e modo HTTP](#modo-mock-e-modo-http)
- [Scripts disponíveis](#scripts-disponíveis)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Regras de contribuição](#regras-de-contribuição)
- [Contrato da API e qualidade](#contrato-da-api-e-qualidade)
- [Desenvolvimento com Lovable](#desenvolvimento-com-lovable)

---

## Visão geral

O frontend segue a abordagem **contract-first**: todas as telas consomem uma única interface tipada (`IVerticeApiClient`), que alterna entre:

- **`MockVerticeApiClient`** (padrão): carregado sob demanda (*lazy import*), simula respostas `401`, `403`, `409`, `422` e falhas injetáveis sobre regras puras em `src/domain/`.
- **`HttpVerticeApiClient`**: consome a API FastAPI real e valida as respostas em runtime com **Zod**.

Stack principal: **React 19**, **TypeScript** (`strict` + `exactOptionalPropertyTypes`), **Vite**, **Tailwind CSS v4**, **TanStack Router / Start**, **TanStack Query**, **Zod**, **Vitest + Testing Library** e **Bun**.

---

## Como rodar localmente (PowerShell)

### Pré-requisitos

- [Bun](https://bun.sh) instalado
- Git

### Instalação e servidor de desenvolvimento

```powershell
git clone <url-do-repositorio>
cd v-rtice-flow
bun install
bun run dev
```

O servidor de desenvolvimento sobe por padrão na **porta `8080`** (`http://localhost:8080`) em **modo mock**, com dados de demonstração persistidos em `localStorage`.

---

## Modo mock e modo HTTP

A configuração de ambiente segue o arquivo [`.env.example`](.env.example). Copie-o para `.env.local` se quiser personalizar localmente:

```powershell
Copy-Item .env.example .env.local
```

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `VITE_USE_MOCK_API` | `true` | `true` (ou não definido) ativa `MockVerticeApiClient`; `false` ativa `HttpVerticeApiClient`. |
| `VITE_API_BASE_URL` | `http://localhost:8000` | URL base do backend FastAPI (sem barra final), usada apenas quando `VITE_USE_MOCK_API=false`. |

### Rodar em modo mock (padrão)

```powershell
bun run dev
```

### Rodar em modo HTTP (conectado ao backend FastAPI)

```powershell
$env:VITE_USE_MOCK_API="false"
$env:VITE_API_BASE_URL="http://localhost:8000"
bun run dev
```

### Build de produção em modo HTTP

```powershell
$env:VITE_USE_MOCK_API="false"
$env:VITE_API_BASE_URL="http://localhost:8000"
bun run build
Remove-Item Env:VITE_USE_MOCK_API, Env:VITE_API_BASE_URL
```

---

## Scripts disponíveis

| Comando | Descrição |
| :--- | :--- |
| `bun run dev` | Inicia o servidor de desenvolvimento Vite (porta `8080`) |
| `bun run build` | Gera o build de produção e regenera `src/routeTree.gen.ts` |
| `bun run build:dev` | Gera o build em modo `development` |
| `bun run preview` | Pré-visualiza o build gerado |
| `bun run lint` | Executa ESLint com `--max-warnings 0` |
| `bun run format` | Formata o repositório com Prettier |
| `bun run test` | Executa toda a suíte Vitest em modo único (`vitest run`) |
| `bun run test:watch` | Executa a suíte Vitest em modo observação |
| `bunx tsc --noEmit` | Executa a verificação estrita de tipos TypeScript |
| `bun audit` | Verifica vulnerabilidades nas dependências |

### Validação obrigatória antes de commit (PowerShell)

```powershell
bun run lint
bunx tsc --noEmit
bun run test
bun run build
```

> Ao adicionar ou renomear arquivos em `src/routes/`, execute `bun run build` antes do `tsc` para regenerar `src/routeTree.gen.ts`.

---

## Estrutura do projeto

```text
src/
├── routes/                         # Telas baseadas em arquivos (TanStack Router)
├── components/vt/                  # Design system Vértice (Vt*) e componentes por domínio
├── domain/                         # Regras de negócio puras marcadas com @migrate-to-backend
├── services/
│   ├── apiClient.ts                # Seletor lazy entre MockVerticeApiClient e HttpVerticeApiClient
│   ├── httpVerticeApiClient.ts     # Cliente HTTP real para o backend FastAPI
│   ├── mockVerticeApiClient.ts     # Implementação mockada fiel ao contrato
│   ├── mock/                       # Seeds, estado em localStorage e credenciais demo isoladas
│   ├── schemas/                    # Schemas Zod de validação em runtime (.exactOptional())
│   └── queryKeys.ts                # Fábrica única de Query Keys e política STALE_TIMES
├── types/                          # Contrato TypeScript (verticeApi.ts e types/domains/)
├── lib/                            # Constantes de domínio, tratamento de erros e utilitários
└── test/                           # Helpers compartilhados de teste
docs/
└── 20-CONTRATO-ENDPOINTS-FASTAPI.md  # Especificação oficial de endpoints, erros e payloads
```

---

## Regras de contribuição

- **Uma etapa por commit:** mantenha cada entrega focada, rastreável e com `lint`, `tsc`, `test` e `build` verdes antes de commitar. Nunca reescreva histórico já publicado (`--force`, `rebase` ou `amend` em commits enviados).
- **Mudança de contrato só com aviso:** qualquer alteração em endpoints, payloads, headers ou códigos de erro exige aviso explícito e atualização sincronizada em `src/types/`, `src/services/schemas/`, `MockVerticeApiClient`, `HttpVerticeApiClient` e `docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`.
- **Arquivos protegidos (não editar):**
  - `vite.config.ts`
  - `src/server.ts`
  - `.lovable/project.json`
- **Isolamento de camadas:** `src/routes/*` e `src/components/*` nunca importam `src/services/mock/*` ou `src/services/mockVerticeApiClient`. Todo acesso passa por `IVerticeApiClient` ou `IPrototypeTools`.
- **Precisão e tipagem:** zero `any` explícito/implícito e zero `float` para valores monetários ou fiscais (use centavos inteiros `*_cents`).
- **Instruções detalhadas de engenharia:** consulte [`AGENTS.md`](AGENTS.md).

---

## Contrato da API e qualidade

- O contrato completo está em [`docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`](docs/20-CONTRATO-ENDPOINTS-FASTAPI.md), definindo endpoints, headers (`X-Organization-Id`, `If-Match`, `Idempotency-Key`), paginação por cursor, exclusão governada (`DELETE` / `DEPENDENCY_CONFLICT`) e erros padronizados (`ApiErrorCode`).
- As regras puras em `src/domain/` carregam a marcação `@migrate-to-backend` para migração direta ao backend FastAPI com os mesmos casos de teste.
- Os schemas em `src/services/schemas/` validam respostas em runtime usando `.exactOptional()` para campos opcionais (`campo?: T`), em conformidade com `exactOptionalPropertyTypes`.

---

## Desenvolvimento com Lovable

Este repositório é sincronizado com o [Lovable](https://lovable.dev). Pushes na branch `main` refletem no editor do Lovable; não edite manualmente o bloco entre `<!-- LOVABLE:BEGIN -->` e `<!-- LOVABLE:END -->` no `AGENTS.md`.
