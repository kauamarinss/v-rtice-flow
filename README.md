# Vértice Flow

Plataforma de automação de processos com agentes de IA, integrações e governança para empresas.

> **Status:** frontend em desenvolvimento ativo, rodando com **dados mockados**.
> O backend (FastAPI + PostgreSQL) será construído em seguida, a partir do contrato de API documentado neste repositório.

---

## Sumário

- [Visão geral](#visão-geral)
- [Funcionalidades](#funcionalidades)
- [Stack](#stack)
- [Arquitetura](#arquitetura)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Como rodar localmente](#como-rodar-localmente)
- [Scripts](#scripts)
- [Modo mock e modo API](#modo-mock-e-modo-api)
- [Contrato da API](#contrato-da-api)
- [Qualidade e testes](#qualidade-e-testes)
- [Roadmap](#roadmap)
- [Desenvolvimento com Lovable](#desenvolvimento-com-lovable)
- [Licença](#licença)

---

## Visão geral

O Vértice Flow permite que empresas criem, publiquem e acompanhem automações (fluxos) que combinam agentes de IA, integrações com sistemas externos e aprovações humanas. Tudo isso com controle de acesso por papéis, isolamento entre organizações (multi-tenant) e trilha de auditoria.

O projeto segue a abordagem **contract-first**: o frontend é construído primeiro, sobre um contrato de API definido e documentado, com uma camada de dados mockada que se comporta como um servidor real. Quando o backend existir, basta trocar o cliente mock pelo cliente HTTP, sem reescrever as telas.

## Funcionalidades

| Módulo | Rota | Descrição |
| :--- | :--- | :--- |
| Inbox operacional | `/inbox` | Visão geral da operação, KPIs e itens que exigem atenção |
| Automações | `/flows` | Listagem, editor visual e versionamento de fluxos |
| Execuções | `/runs` | Histórico, filtros por período e detalhe de cada execução |
| Agentes de IA | `/agents` | Estúdio para configurar agentes e seus vínculos |
| Provedores de IA | `/ai-providers` | Chaves, provedor padrão e política de fallback |
| Integrações e MCP | `/integrations` | Catálogo de conectores, OAuth e servidores MCP |
| Variáveis e segredos | `/variables` | Variáveis de ambiente usadas pelos fluxos |
| Modelos | `/templates` | Modelos prontos de automação |
| Equipe | `/team` | Membros, convites, papéis e matriz de permissões (RBAC) |
| Faturamento | `/billing` | Consumo e solicitações de capacidade |
| Configurações | `/settings` | Perfil, notificações, segurança e janelas de congelamento |
| Painel executivo | `/admin` | Gestão de organizações (super admin) |

## Stack

- **React** + **TypeScript** (modo `strict`)
- **Vite** como bundler
- **Tailwind CSS** + design system próprio (componentes `Vt*`, tokens `--vt-*`)
- **TanStack Router** (rotas baseadas em arquivos, `routeTree.gen.ts` gerado no build)
- **TanStack Query** para cache e sincronização de dados
- **Zod** para validação do contrato em runtime
- **Vitest** + **Testing Library** para testes
- **Bun** como gerenciador de pacotes e executor de scripts

Backend planejado: **FastAPI** + **Pydantic** + **PostgreSQL**.

## Arquitetura

```
Telas (src/routes, src/components)
        │
        ▼
TanStack Query (queryKeys centralizadas)
        │
        ▼
IVerticeApiClient  ← contrato único da aplicação
        │
   ┌────┴─────────────────────┐
   ▼                          ▼
MockVerticeApiClient     HttpVerticeApiClient
(dados mockados,         (chamadas reais ao
 regras em src/domain)    FastAPI, validadas com Zod)
```

Princípios:

- **As telas nunca importam o mock diretamente.** Todo acesso a dados passa pelo `IVerticeApiClient`.
- **Regras de negócio ficam em funções puras** em `src/domain/`, marcadas com `@migrate-to-backend`. Hoje rodam no frontend; depois serão reimplementadas no backend usando os mesmos casos de teste.
- **O mock se comporta como um servidor:** responde 401 sem sessão, 403 sem permissão, 409 em conflitos e permite simular falhas.
- **Valores monetários** são sempre centavos inteiros (`*_cents`), nunca `float`.

## Estrutura de pastas

```
src/
├── routes/            # Telas (rotas baseadas em arquivos)
├── components/vt/     # Design system e componentes da aplicação
├── domain/            # Regras de negócio puras (migram para o backend)
├── services/
│   ├── apiClient.ts               # Escolhe mock ou HTTP
│   ├── mockVerticeApiClient.ts    # Implementação mockada do contrato
│   ├── httpVerticeApiClient.ts    # Implementação HTTP do contrato
│   ├── mock/                      # Dados mockados (seed) e lógica do mock
│   ├── schemas/                   # Schemas Zod do contrato
│   └── queryKeys.ts               # Chaves e política de cache do TanStack Query
├── types/             # Tipos do contrato (verticeApi.ts e domains/)
├── lib/               # Utilitários (tratamento de erros, tenant etc.)
└── test/              # Helpers de teste
docs/
└── 20-CONTRATO-ENDPOINTS-FASTAPI.md   # Contrato da API
```

## Como rodar localmente

### Pré-requisitos

- [Bun](https://bun.sh) instalado
- Git

### Instalação

```bash
git clone <url-do-repositorio>
cd v-rtice-flow
bun install
bun run dev
```

O sistema abre em modo mock, com dados de demonstração. No modo mock, a tela de login mostra as dicas de acesso de demonstração.

## Scripts

| Comando | O que faz |
| :--- | :--- |
| `bun run dev` | Inicia o servidor de desenvolvimento |
| `bun run build` | Gera o build de produção (e regenera `routeTree.gen.ts`) |
| `bun run test` | Roda a suíte de testes |
| `bun run lint` | Verifica o código com ESLint |
| `bunx tsc --noEmit` | Checa os tipos do TypeScript |
| `bun audit` | Verifica vulnerabilidades nas dependências |

Ordem recomendada de validação antes de cada commit:

```bash
bun run lint
bunx tsc --noEmit
bun run test
bun run build
```

> Ao criar uma rota nova, rode `bun run build` **antes** do `tsc`, para regenerar o `routeTree.gen.ts`.

## Modo mock e modo API

O modo é controlado pela variável de ambiente `VITE_USE_MOCK_API`. Enquanto o backend não existe, o **modo mock é o padrão**.

| Valor | Comportamento |
| :--- | :--- |
| não definido ou `true` | Usa os dados mockados de `src/services/mock/` |
| `false` | Usa o `HttpVerticeApiClient` e chama a API real |

Build em modo API:

```powershell
# Windows (PowerShell)
$env:VITE_USE_MOCK_API="false"; bun run build; Remove-Item Env:VITE_USE_MOCK_API
```

```bash
# Linux / macOS
VITE_USE_MOCK_API=false bun run build
```

## Contrato da API

O contrato completo está em [`docs/20-CONTRATO-ENDPOINTS-FASTAPI.md`](docs/20-CONTRATO-ENDPOINTS-FASTAPI.md) e é a especificação que o backend FastAPI vai implementar. Ele define:

- endpoints, métodos, paths, corpos e respostas;
- formato padronizado de erros (`ApiErrorCode`) e códigos HTTP;
- headers obrigatórios: `X-Organization-Id` (tenant), `If-Match` (concorrência otimista) e `Idempotency-Key`;
- paginação por cursor, filtros e `status_counts`;
- exclusão governada (`DELETE` com `DEPENDENCY_CONFLICT` e soft delete via `deleted_at`).

Qualquer mudança no contrato deve ser feita nas três camadas ao mesmo tempo (tipos, mock e cliente HTTP) e documentada nesse arquivo.

## Qualidade e testes

- TypeScript em modo `strict`, com `exactOptionalPropertyTypes`
- Validação das respostas da API com Zod (no cliente HTTP e no mock em desenvolvimento)
- Teste de paridade que confere todos os métodos do cliente HTTP contra o contrato
- Testes de domínio para as regras em `src/domain/`
- Testes de interface com Testing Library, incluindo estados de carregamento, erro e vazio

## Roadmap

- [x] Base do frontend, design system e telas principais
- [x] Camada de dados mockada atrás do contrato
- [ ] Playbook v2.1: blindagem do frontend (segurança, cache, contrato, erros)
- [ ] Playbook v3: excelência do frontend (bundle, código morto, E2E, contrato completo)
- [ ] Backend FastAPI + PostgreSQL seguindo o contrato
- [ ] Troca do modo mock pela API real

## Desenvolvimento com Lovable

Este projeto também é editado pelo [Lovable](https://lovable.dev). As alterações feitas no editor do Lovable são commitadas neste repositório, e os pushes para a branch `main` voltam a sincronizar com o Lovable.

- Projeto no Lovable: https://lovable.dev/projects/0466ce20-9eda-4159-bd17-ee0fef63341f
- Não edite manualmente o bloco gerenciado pelo Lovable no `AGENTS.md`.

## Licença

Todos os direitos reservados. Uso, cópia ou distribuição dependem de autorização do autor.
