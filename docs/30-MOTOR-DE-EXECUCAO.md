# Motor de Execução de Automações — Especificação Executável v1 (`LV-62` / C09)

> **Status:** Normativo (marco M3) · **Fonte de verdade executável:** [`src/domain/engine/`](../src/domain/engine/) · **Vetores compartilhados:** [`docs/contract-fixtures/`](./contract-fixtures/) (`expressions.json`, `conditions.json`, `compiler.json`, `engine-scenarios.json`, `node-catalog.json`).
>
> O backend FastAPI (**BE-07** e **BE-09**) deve implementar este motor passando em **100%** das 5 fixtures de contrato geradas pelo frontend. A avaliação deve ser 100% determinística, sem `eval`, sem `Function`, e com aritmética decimal exata (inteiros / `BigInt` / `Decimal`, nunca ponto flutuante).

---

## 1. Modelo de Execução e Estados

Uma execução (`RunDetail`) percorre um grafo dirigido acíclico (`WorkflowGraph`) registrando o estado global da execução (`RunStatus`) e o estado individual de cada etapa (`RunStep.status: StepStatus`).

### 1.1 Estados e Campos de `RunStep`

- **`RunStatus`:** `"queued" | "running" | "waiting_approval" | "requires_reconciliation" | "succeeded" | "failed" | "cancelled" | "expired"`
- **`StepStatus`:** `RunStatus | "skipped"` (`"skipped"` é exclusivo de etapas cujo ramo não foi tomado; uma execução inteira nunca termina como `"skipped"`).
- **Campos de telemetria e erro em `RunStep`:**
  - `subtype?: string` — subtipo do catálogo de nós (ex.: `logic_if_else`, `action_http`, `gov_approval`).
  - `attempt?: number` — número da tentativa executada (inteiro 1-based; omitido em etapas `"skipped"`).
  - `error_code?: string` — código estruturado em caso de falha ou reconciliação (ex.: `BUDGET_EXCEEDED`, `EXPRESSION_MISSING_REQUIRED`, `REMOTE_TIMEOUT_UNCERTAIN`).
  - `error_message?: string` — diagnóstico legível da falha da etapa.

### 1.2 Tabela de Transições Permitidas — `RunStatus`

| Estado atual | Próximos estados permitidos | Motivo / Gatilho |
| --- | --- | --- |
| `queued` | `running`, `cancelled` | Worker inicia a execução ou operador cancela antes do início. |
| `running` | `waiting_approval`, `requires_reconciliation`, `succeeded`, `failed`, `cancelled` | Atingiu nó `gov_approval` em produção; efeito externo incerto; término sem erro; falha `halt_run` ou `BUDGET_EXCEEDED`; cancelamento. |
| `waiting_approval` | `running`, `succeeded`, `failed`, `cancelled`, `expired` | Decisão humana (`approved`/`rejected`) retoma o grafo; SLA expirado leva à porta `expired` (ou encerra como `expired` se sem ramo). |
| `requires_reconciliation` | `queued`, `succeeded`, `cancelled` | `authorize_single_retry` → `queued`; `mark_already_committed` → `succeeded`; `abort` → `cancelled` (`verify_remote` mantém `requires_reconciliation`). |
| `succeeded` | *(terminal)* | Sem transições posteriores. |
| `failed` | *(terminal)* | Sem transições posteriores. |
| `cancelled` | *(terminal)* | Sem transições posteriores. |
| `expired` | *(terminal)* | Sem transições posteriores. |

### 1.3 Tabela de Transições Permitidas — `StepStatus`

| Estado atual | Próximos estados permitidos | Motivo / Gatilho |
| --- | --- | --- |
| `queued` | `running`, `skipped`, `cancelled` | Etapa pronta para executar; todas as arestas de entrada ficaram inativas (`skipped`); execução cancelada. |
| `running` | `succeeded`, `failed`, `waiting_approval`, `requires_reconciliation`, `cancelled` | Conclusão determinística; erro após esgotar retentativas ou `BUDGET_EXCEEDED`; pausa em `gov_approval`; operação externa incerta. |
| `waiting_approval` | `succeeded`, `failed`, `expired`, `cancelled` | Decisão registrada (etapa conclui e ativa porta `approved`, `rejected` ou `expired`). |
| `requires_reconciliation` | `queued`, `succeeded`, `cancelled` | Ações auditadas de reconciliação (`authorize_single_retry`, `mark_already_committed`, `abort`). |
| `skipped` | *(terminal)* | Etapa nunca iniciada (`started_at: null`, `finished_at: null`, `duration_ms: 0`). |
| `succeeded` | *(terminal)* | Saída imutável publicada no contexto sob `nodes[node.id]`. |
| `failed` | *(terminal)* | Erro registrado em `error_code` e `error_message` (pode ativar porta `quarantined`/`error` conforme `failure_mode`). |
| `cancelled` | *(terminal)* | Sem transições posteriores. |
| `expired` | *(terminal)* | Sem transições posteriores. |

---

## 2. Semântica do Grafo (DAG)

1. **Gatilho único:** todo grafo válido possui **exatamente 1** nó da categoria `trigger`. Nenhum gatilho → `GRAPH_NO_TRIGGER`; 2 ou mais → `GRAPH_MULTIPLE_TRIGGERS`.
2. **Aciclicidade:** o grafo deve ser um DAG (grafo dirigido acíclico). Qualquer ciclo é erro estático (`GRAPH_CYCLE`).
3. **Regra de disparo por nó (convergência):**
   - Cada aresta inicia no estado `pending` e transita para `active` ou `inactive` quando seu nó de origem conclui (ou é `skipped`).
   - Um nó torna-se **resolvido** somente quando **todas** as suas arestas de entrada deixaram o estado `pending`.
   - Se o nó possui arestas de entrada e **todas** são `inactive`, o nó **não executa**: recebe status `skipped` e propaga `inactive` para todas as suas arestas de saída.
   - Se o nó possui ao menos uma aresta de entrada `active` (e nenhuma `pending`), o nó executa. Isso permite convergência (*merge*) natural após ramificações exclusivas (`logic_if_else`, `logic_switch`, `gov_approval`).
4. **Aresta sem `condition`:** está sempre `active` quando o nó de origem termina com `succeeded` — exceto em `logic_filter` quando o registro não passa no filtro (`passed === false`), caso em que arestas sem `condition` ficam `inactive` e apenas a porta `filtered_out` fica `active`.
5. **Desfecho terminal (`gov_terminal`):** encerra seu ramo imediatamente e não pode possuir arestas de saída (`EDGE_CONDITION_INVALID`).
6. **Condição de término da execução:** a execução encerra quando não existem nós prontos nem nós pendentes aguardando resolução (ou imediatamente ao entrar em `waiting_approval`, `requires_reconciliation` ou falha fatal `halt_run`/`BUDGET_EXCEEDED`).

### 2.1 Portas Condicionais Oficiais do Catálogo

| Subtipo | Portas condicionais válidas (`GraphEdge.condition`) | Comportamento padrão |
| --- | --- | --- |
| `logic_if_else` | `true_branch`, `false_branch` | Ativa a porta correspondente ao resultado booleano; a outra fica `inactive`. |
| `logic_and_or` | `true_branch`, `false_branch` | Avalia grupo `AND`/`OR` e ativa `true_branch` ou `false_branch`. |
| `logic_switch` | Cada `match` declarado em `switch_cases_json` + `"default"` | Compara `switch_field` com os casos na ordem declarada; sem match, ativa `"default"`. |
| `logic_filter` | `passed`, `filtered_out` | Se `passed === true`, ativa `passed` e arestas incondicionais; se `false`, ativa apenas `filtered_out`. |
| `logic_branch` | *(incondicional — fan-out paralelo)* | Ativa todas as arestas de saída simultaneamente. |
| `logic_error_handler` | `normal`, `error`, `quarantined` | Sem erro upstream ativa `normal`; ao capturar erro upstream ativa `error` ou `quarantined` conforme `fallback_action`. |
| `gov_approval` | `approved`, `rejected`, `expired` | Ativa a porta correspondente à decisão humana (ou `approved` em modo `shadow` via `shadow_auto`). |
| `gov_quarantine` | `quarantined` (+ incondicional para itens válidos) | Encaminha itens isolados para `quarantined` sem interromper itens válidos. |
| `gov_terminal` | *(nenhuma aresta de saída permitida)* | Encerra o ramo registrando `final_outcome`. |
| Qualquer nó com `failure_mode === "quarantine"` ou `quarantine_port === true` | `quarantined` (+ portas próprias do subtipo) | Em falha isolável, ativa `quarantined` e inativa as demais saídas. |

---

## 3. Contexto de Dados e Segredos

Durante a execução, todas as expressões resolvem contra um contexto estruturado composto por **4 raízes**:

| Raiz | Conteúdo | Observações |
| --- | --- | --- |
| `trigger` | Payload inicial da execução e arquivos anexos (`trigger.files`) | Populado pelo nó gatilho no início da execução. |
| `<node_id>` | Objeto de saída (`output_payload`) publicado por qualquer etapa ancestral já concluída | Ex.: `{{src_nfe_xml.total_cents}}`, `{{parse_nfe.items[0].sku}}`. |
| `vars` | Variáveis de ambiente da organização + variáveis locais definidas por `data_variable` | **Nota de migração:** `vars` é a raiz canônica do motor (substituindo a notação provisória `env.*` exibida na prévia visual da UI em `/variables`). |
| `run` | Metadados imutáveis da execução: `run.id`, `run.mode`, `run.started_at` | Somente leitura. |

### 3.1 Resolução de Ambiente em `vars` (`VariableEnvironment`)

O cofre de variáveis (`EnvironmentVariable.environment`) define 4 escopos: `"all" | "draft" | "shadow" | "production"`.

| `RunMode` | Ambientes carregados em `vars` | Regra de precedência |
| --- | --- | --- |
| `production` | `all` + `production` | `production` sobrescreve `all` para a mesma chave. |
| `shadow` | `all` + `production` (+ `shadow` se presente) | `production` (ou `shadow` se explícito) sobrescreve `all`; nunca carrega variáveis exclusivas de `draft`. |
| `simulation` | `all` + `draft` | `draft` sobrescreve `all`; nunca expõe segredos exclusivos de produção. |

### 3.2 Isolamento e Mascaramento de Variáveis Secretas

- Variáveis com `is_secret === true` **somente** são resolvidas em texto claro dentro de campos de credencial de nós de ação (`allowSecrets: true`, ex.: `auth_secret_ref` / cabeçalho `Authorization` de `action_http` ou credenciais de `action_connector`).
- Em qualquer outro campo (mapeamentos, prompts de IA, logs, eventos, `input_payload`, `output_payload`, `audit_notes`), qualquer referência a variável secreta é mascarada como `"••••"` (`SECRET_MASK`) com emissão de aviso `SECRET_MASKED`.
- Adicionalmente, uma varredura de redação (`redactSecretsInJson`) garante que nenhum valor literal de segredo vaze em saídas ou eventos serializados.

---

## 4. Linguagem de Referências (`{{ caminho }}`)

Implementada em [`src/domain/engine/expressions.ts`](../src/domain/engine/expressions.ts) e verificada por [`docs/contract-fixtures/expressions.json`](./contract-fixtures/expressions.json) (52 casos).

### 4.1 Gramática EBNF

```ebnf
template       = { text | interpolation } ;
interpolation  = "{{" , ws , path , ws , "}}" ;
path           = root , { segment } ;
root           = identifier ;
segment        = "." , identifier | "[" , index , "]" ;
identifier     = ( letter | "_" ) , { letter | digit | "_" | "-" } ;
index          = digit , { digit } ;
ws             = { " " | "\t" | "\n" | "\r" } ;
letter         = "A".."Z" | "a".."z" ;
digit          = "0".."9" ;
text           = (* qualquer sequência sem "{{" e sem "}}" *) ;
```

### 4.2 Regras de Avaliação e Segurança

1. **Espaços internos:** espaços em branco imediatamente após `{{` e antes de `}}` são ignorados (`{{ src_nfe_xml.total_cents }}` equivale a `{{src_nfe_xml.total_cents}}`).
2. **Preservação de tipo:** quando o template inteiro consiste em **exatamente uma** `interpolation` sem texto antes ou depois, o resultado preserva o tipo JSON original (`number`, `boolean`, `null`, `array`, `object`, `string`).
3. **Interpolação em string:** quando há texto literal ao redor ou múltiplas referências (ex.: `"NFe {{n.num}}"` ou `" {{n.val}}"`), o resultado é sempre `string`:
   - `null` → `""` (string vazia);
   - `string` → literal;
   - `number` / `boolean` → conversão decimal/textual canônica (`String(v)`);
   - `array` / `object` → serialização JSON compacta.
4. **Referência inexistente:**
   - Resolve como `null` (ou `""` em interpolação mista) e registra aviso `MISSING_REFERENCE` na etapa.
   - Se o campo for marcado como **obrigatório** (`required: true`) **e** o nó tiver `failure_mode === "halt_run"`, a resolução falha com `error_code: "EXPRESSION_MISSING_REQUIRED"`.
5. **Restrições estritas de segurança:**
   - Proibido chamadas de função (`a.b()`), operadores aritméticos/lógicos (`a + b`, `a ? b : c`), índices negativos (`[-1]`), índices textuais (`['x']`), chaves vazias (`{{}}`), chaves desbalanceadas ou aninhadas.
   - Proibido acesso a propriedades de protótipo ou internos de runtime em qualquer segmento: `__proto__`, `prototype`, `constructor`, `toString`, `valueOf`, `hasOwnProperty`, `__defineGetter__`, `__defineSetter__`, `__lookupGetter__`, `__lookupSetter__`, `__class__`, `__dict__`, `__globals__`, `__builtins__`, `__subclasses__`. Qualquer violação resulta em `EXPRESSION_INVALID`.

---

## 5. Linguagem de Condições (`{ field, operator, value }`)

Implementada em [`src/domain/engine/conditions.ts`](../src/domain/engine/conditions.ts) e verificada por [`docs/contract-fixtures/conditions.json`](./contract-fixtures/conditions.json) (36 casos).

### 5.1 Operadores Canônicos e Aliases do Inspetor Visual

O inspetor visual (`LOGIC_OPERATORS` em `src/domain/nodeInspector.ts`) oferece 8 rótulos (`==`, `!=`, `>`, `>=`, `<`, `<=`, `contém`, `vazio`). O motor normaliza todos eles para os **11 operadores canônicos**:

| Operador canônico | Aliases aceitos | Semântica normativa |
| --- | --- | --- |
| `equals` | `==` | Igualdade tipada: `null` (aceita literal `"null"`), `boolean` (aceita `"true"`/`"false"`), **decimal exato** se ambos forem números/strings decimais válidos (ex.: `"48230.75" == "48230.7500"`), ou **texto case-sensitive** por code-point. |
| `not_equals` | `!=` | Negação exata de `equals`. |
| `gt` | `>` | Maior que, exclusivamente sobre **decimais exatos** (`BigInt`/`Decimal`, nunca float). Retorna `false` se qualquer lado for `null` ou não numérico. |
| `gte` | `>=` | Maior ou igual (decimal exato). |
| `lt` | `<` | Menor que (decimal exato). |
| `lte` | `<=` | Menor ou igual (decimal exato). |
| `contains` | `contém` | Em `string`: substring **case-insensitive** (Unicode lowercase, equivalente a `.toLowerCase()` em JS e `.lower()` em Python). Em `array`: verifica se algum item satisfaz `equals`. Para `null`/escalares não string: `false`. |
| `not_contains` | `não contém` | Negação exata de `contains`. |
| `in` | — | Se o lado direito for `array` (via `{{...}}`), testa pertencimento com `equals`; se for `string`, divide por vírgula `,` aplicando `.trim()` em cada elemento. |
| `is_empty` | `vazio` | `true` para `null`, `""`, strings contendo apenas espaços, `[]` e `{}`. **`0` e `false` NÃO são vazios** (`false`). Ignora `value`. |
| `is_not_empty` | `não vazio` | Negação exata de `is_empty`. Ignora `value`. |

### 5.2 Regras Adicionais

- **Lado direito dinâmico:** tanto `field` quanto `value` aceitam expressões `{{ caminho }}`.
- **Aritmética decimal exata:** números e strings decimais no formato `/^[+-]?\d+(?:\.\d+)?$/` são normalizados para inteiros escalados (`BigInt` no TS, `Decimal` no Python), alinhando escalas sem conversão para `float64`. Exemplo: `"999999999999999999.01" < "999999999999999999.02"` é avaliado corretamente como `true`.
- **Combinadores:** `AND` exige que todas as regras passem; `OR` exige ao menos uma regra verdadeira. Lista vazia retorna `false` (e é rejeitada pelo compilador como `NODE_CONFIG_INVALID`).

---

## 6. Catálogo de Nós e Escopo Executável na v1

Auditoria verificada em [`src/components/vt/editor/nodeCatalog.ts`](../src/components/vt/editor/nodeCatalog.ts) e `NodeCatalogDrawer.tsx`: existem **36 subtipos estáticos** distribuídos em **6 categorias** (8 `trigger`, 8 `logic`, 8 `data`, 3 `action`, 6 `ai`, 3 `governance`) mais **1 subtipo dinâmico** (`ai_agent_ref`, criado ao arrastar um agente cadastrado de `/agents`), totalizando **37 subtipos**.

- **Executáveis na v1 (`EXECUTABLE_SUBTYPES_V1`):** **26 subtipos** (25 estáticos + `ai_agent_ref`).
- **Fora da v1 (`NON_EXECUTABLE_SUBTYPES_V1`):** **11 subtipos**.
- **Decisão sobre `data_transform`:** mantido **fora da v1**. No catálogo (`nodeCatalog.ts`), `data_transform` declara apenas `{ normalize_currency_cents: true }` e não possui mapeamento declarativo explícito de campos de entrada/saída no inspetor; torná-lo equivalente a `data_map` introduziria regras implícitas divergentes entre cliente e servidor. Na v1, transformações declarativas usam `data_map` ou `data_json`.
- **Decisão sobre `logic_branch` e `ai_agent_ref`:** incluídos na **v1**. `logic_branch` representa fan-out paralelo determinístico (semântica já nativa do DAG) e `ai_agent_ref` compartilha exatamente o mesmo contrato de execução dos demais nós `ai_*` vinculado a um `agent_id`.

### 6.1 Tabela Completa dos 37 Subtipos

Os JSON Schemas formais de cada config estão exportados em [`docs/contract-fixtures/node-catalog.json`](./contract-fixtures/node-catalog.json).

| Subtipo | Categoria (`kind`) | v1? | Campos principais de `config` | Saída padrão (`output_schema`) |
| --- | --- | --- | --- | --- |
| `trigger_manual` | `trigger` (`source`) | **Sim** | `trigger_mode?` | `triggered_by`, `reference_id`, `triggered_at` + payload inicial |
| `trigger_schedule` | `trigger` (`source`) | **Sim** | `cron_expression` (5 campos), `timezone?` | `scheduled_at`, `cron_expression`, `window_id` |
| `trigger_webhook` | `trigger` (`source`) | **Sim** | `http_method?`, `webhook_url_demo?`, `signature_header?` | `event_id`, `event_type`, `payload_json` + payload recebido |
| `trigger_new_record` | `trigger` (`source`) | Não | `event_entity` | `record_id`, `entity_name`, `customer_name`, `amount_cents` |
| `trigger_data_change` | `trigger` (`source`) | Não | `watched_field` | `record_id`, `field_changed`, `previous_value`, `new_value` |
| `trigger_email` | `trigger` (`source`) | Não | `mailbox_filter`, `has_attachment` | `message_id`, `from_email`, `subject`, `attachment_name` |
| `trigger_external_event` | `trigger` (`source`) | Não | `event_topic` | `topic`, `external_id`, `emitted_at` |
| `trigger_subworkflow` | `trigger` (`source`) | Não | `parent_workflow_code` | `caller_workflow_code`, `caller_run_id`, `input_reference` |
| `logic_if_else` | `logic` (`decision`) | **Sim** | `logic_combinator?`, `logic_conditions_json` | `condition_passed`, `matched_branch` |
| `logic_switch` | `logic` (`decision`) | **Sim** | `switch_field`, `switch_cases_json` | `matched_case`, `evaluated_value` |
| `logic_and_or` | `logic` (`decision`) | **Sim** | `logic_combinator?`, `logic_conditions_json` | `all_rules_passed`, `passed_count`, `matched_branch` |
| `logic_filter` | `logic` (`decision`) | **Sim** | `logic_combinator?`, `logic_conditions_json` | `passed`, `matched_branch` |
| `logic_loop` | `logic` (`deterministic`) | Não | `loop_collection_expr`, `max_iterations` | `iterations_executed`, `current_item_index` |
| `logic_wait` | `logic` (`deterministic`) | **Sim** | `wait_duration` (`int >= 1`), `wait_unit` (`segundos\|minutos\|horas\|dias`) | `resumed_at`, `waited_seconds` |
| `logic_branch` | `logic` (`decision`) | **Sim** | `branch_strategy?` (`parallel_all`) | `branches_started` |
| `logic_error_handler` | `logic` (`deterministic`) | **Sim** | `max_retries?` (`0..5`), `fallback_action?` | `error_caught`, `recovery_path` |
| `data_query` | `data` (`deterministic`) | Não | `query_limit` | `records_found`, `first_record_id` |
| `data_transform` | `data` (`deterministic`) | Não | `normalize_currency_cents` | `normalized_document`, `amount_cents` |
| `data_map` | `data` (`deterministic`) | **Sim** | `strict_schema?`, `mappings_json?` (+ `input_mappings`) | `mapped_payload` (+ chaves mapeadas) |
| `data_filter` | `data` (`deterministic`) | **Sim** | `source_expression?`, `logic_combinator?`, `logic_conditions_json?` | `valid_items`, `filtered_out_items`, `valid_items_count`, `filtered_out_count` |
| `data_join` | `data` (`deterministic`) | Não | `join_key` | `matched_rows`, `unmatched_rows` |
| `data_format_convert` | `data` (`deterministic`) | **Sim** | `source_format`, `target_format` (`csv↔json`, `xml\|xml_nfe→json`), `source_expression?`, `delimiter?` | `converted_format`, `items_extracted`, `data` (NF-e com `total_cents` inteiro) |
| `data_json` | `data` (`deterministic`) | **Sim** | `json_path?`, `source_expression?`, `template_json?` | `json_result` |
| `data_variable` | `data` (`deterministic`) | **Sim** | `variable_name` (identificador), `variable_expression` | `variable_name`, `variable_value` |
| `action_connector` | `action` (`action`) | **Sim** | `idempotent?`, `writes_external?`, `params_json?`, `auth_secret_ref?` + `connection_id` | `remote_status`, `remote_ref` (ou schema da capacidade) |
| `action_mcp_tool` | `action` (`action`) | Não | `connection_id`, `capability_key` | `mcp_status`, `result_json` |
| `action_http` | `action` (`action`) | **Sim** | `http_method`, `http_url`, `headers_json?`, `body_json?`, `auth_secret_ref?`, `idempotent?` | `status_code`, `response_body` |
| `ai_classify` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?`, `output_schema_json?` | `category`, `confidence_pct` |
| `ai_extract` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?`, `output_schema_json?` | `extracted_entity`, `extracted_amount_cents` |
| `ai_analyze` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?`, `output_schema_json?` | `risk_level`, `analysis_summary` |
| `ai_summarize` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?`, `output_schema_json?` | `executive_summary` |
| `ai_generate` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?`, `output_schema_json?` | `generated_text` |
| `ai_agent_ref` | `ai` (`ai_agent`) | **Sim** | `ai_prompt?`, `temperature_tenths?`, `max_tokens?` + `agent_id` obrigatório | `classification`, `confidence_pct`, `recommendation` |
| `ai_orchestrate` | `ai` (`ai_agent`) | Não | `ai_prompt?` | `consolidated_decision`, `delegated_agents_count` |
| `gov_approval` | `governance` (`approval`) | **Sim** | `sla_hours?` (`1..720 \| null`), `approval_ceiling_cents?` (`int >= 0 \| null`) | `decision`, `approved_total_cents`, `decided_by` |
| `gov_quarantine` | `governance` (`deterministic`) | **Sim** | `quarantine_port?`, `reason_expression?` | `valid_rows_forwarded`, `quarantined_rows_count` |
| `gov_terminal` | `governance` (`terminal`) | **Sim** | `final_outcome?` | `final_outcome` |

---

## 7. Falhas, Retentativas, Timeouts e Reconciliação

### 7.1 Valores de `failure_mode`

| Valor | Comportamento |
| --- | --- |
| `halt_run` | Interrompe a execução imediatamente com `RunStatus = "failed"` e propaga `error_code` / `error_message`. |
| `quarantine` | Isola registros/falhas recuperáveis na porta `quarantined` (ou `QuarantineRecord`) sem travar itens válidos; ativa arestas `condition === "quarantined"` e inativa as demais. |
| `retry_once` | Reexecuta no máximo 1 vez (somente se idempotente ou leitura), preservando a mesma `idempotency_key`; persistindo o erro, falha a etapa. |
| `escalate` | Encaminha a exceção para tratamento humano / fila operacional ou para `logic_error_handler` conectado. |

### 7.2 Parâmetros de Retentativa e Timeout

- **`retry_max_attempts`:** inteiro de `0` a `5`.
  - Padrão **`0`** para ações com efeito externo (`writes_external !== false` ou `action_http` com `POST`/`PUT`/`PATCH`/`DELETE` não idempotente).
  - Padrão **`2`** para leituras externas (`GET` / `writes_external === false`) e etapas de IA (`ai_*`).
- **`retry_backoff_seconds`:** inteiro de `1` a `300`, com espera exponencial: `min(300, base * 2^(attempt - 1))`.
- **`timeout_seconds`:** inteiro de `1` a `300` (teto absoluto: **300 s**).
  - Padrão **`10 s`** para lógica, dados, gatilhos e governança;
  - Padrão **`30 s`** para ações/integrações;
  - Padrão **`120 s`** para etapas de IA.
- **Zero Retry Cego (Regra Inviolável):** uma ação com efeito externo não idempotente cujo resultado se torne incerto (ex.: timeout de rede após despacho, erro `5xx` sem confirmação de rollback) **nunca** é reexecutada automaticamente. O motor grava uma operação externa (`ExternalOp`) com `status: "uncertain"`, transita etapa e execução para `requires_reconciliation` e exige decisão humana auditada (`verify_remote`, `mark_already_committed`, `authorize_single_retry` ou `abort`).

---

## 8. Modos de Execução (`RunMode`)

| Aspecto | `simulation` | `shadow` | `production` |
| --- | --- | --- | --- |
| Grafo aceito | Aceita `draft_graph` não salvo (ou grafo salvo) | Apenas grafo promovido em `shadow` | Apenas grafo `published` |
| Variáveis (`vars`) | `all` + `draft` | `all` + `production` (+ `shadow`) | `all` + `production` |
| Leituras externas | Reais se houver conexão ativa; senão saída simulada de `output_schema` | **Reais** | **Reais** |
| Escritas externas | **Bloqueadas fisicamente:** saída simulada de `output_schema` + evento `would_execute` | **Bloqueadas fisicamente:** registra proposta em evento `would_execute` sem gravar | **Reais** (com `idempotency_key` e reconciliação se incerto) |
| Etapas de IA | Reais se houver provedor/chave; senão saída simulada | Reais | Reais |
| `gov_approval` | Simula decisão (padrão `approved` ou override de teste) | Registra proposta e segue automaticamente pela porta `approved` com nota **`shadow_auto`** | Pausa a execução em `waiting_approval` aguardando decisão humana + SoD + alçada |

---

## 9. Orçamento de IA (`budget_cap_cents`)

- `WorkflowDetail.budget_cap_cents` (inteiro em centavos, ou `null` para sem teto por execução) limita o custo acumulado de todas as etapas de IA (`estimated_ai_cost_cents`) naquela execução.
- Antes (ou no contabilizador) de cada etapa de IA, se `accumulated_cost_cents + step_cost_cents > budget_cap_cents`:
  - a etapa falha imediatamente com `status: "failed"` e `error_code: "BUDGET_EXCEEDED"`;
  - o motor emite o evento `budget_exceeded`;
  - a execução encerra com `RunStatus = "failed"` (nunca contornável por `quarantine` ou `retry_once`).

---

## 10. Compilador Estático (`validateGraph`)

Executado em `POST /api/v1/workflows/{id}/validate` e como pré-condição obrigatória em `POST /api/v1/workflows/{id}/status` quando `target_status` é `"shadow"` ou `"published"`. Implementado em [`src/domain/engine/compiler.ts`](../src/domain/engine/compiler.ts) e testado por [`docs/contract-fixtures/compiler.json`](./contract-fixtures/compiler.json) (24 casos).

| Código (`ValidationIssueCode`) | Severidade | Condição que dispara o código |
| --- | --- | --- |
| `GRAPH_EMPTY` | `error` | `graph.nodes.length === 0`. |
| `GRAPH_NO_TRIGGER` | `error` | Nenhum nó da categoria `trigger`. |
| `GRAPH_MULTIPLE_TRIGGERS` | `error` | 2 ou mais nós da categoria `trigger`. |
| `GRAPH_CYCLE` | `error` | Ciclo detectado no grafo dirigido (Kahn). |
| `NODE_UNREACHABLE` | `error` | Nó não-gatilho inalcançável a partir do gatilho. |
| `EDGE_DANGLING` | `error` | Aresta referencia `source` ou `target` inexistente em `graph.nodes`. |
| `EDGE_CONDITION_INVALID` | `error` | Aresta saindo de `gov_terminal` ou com `condition` fora das portas válidas do nó de origem. |
| `NODE_CONFIG_INVALID` | `error` | `node.config` viola o schema Zod do subtipo ou possui campo `*_json` malformado/inválido. |
| `EXPRESSION_INVALID` | `error` | Expressão `{{...}}` viola a gramática EBNF ou acessa propriedade proibida (`__proto__`, `constructor`, etc.). |
| `EXPRESSION_UNKNOWN_REF` | `error` (nó/`run`) · `warning` (`vars`) | Referência aponta para nó inexistente, nó não-ancestral no DAG, propriedade desconhecida de `run`, ou chave de `vars` ausente no ambiente. |
| `NODE_NOT_EXECUTABLE` | **`warning`** em `draft_only` · **`error`** em `shadow`/`published` | Subtipo não pertence a `EXECUTABLE_SUBTYPES_V1`. |
| `CONNECTION_REQUIRED` | `error` | Nó `action_connector` sem `connection_id` ou vinculado a conexão inexistente/desativada. |
| `CONNECTION_DRAFT_IN_PRODUCTION` | `error` | Em `targetStatus === "published"`, nó referencia conexão com `environment === "draft"`. *(Unifica o código legado `DRAFT_CONNECTION_FORBIDDEN`.)* |
| `AGENT_REQUIRED` | `error` | `ai_agent_ref` sem `agent_id`, agente vinculado inexistente/arquivado, ou nó `ai_*` sem agente nem provedor ativo. |

- Um relatório de validação tem `valid: true` se e somente se **não existir nenhuma issue com `severity === "error"`**.
- Promoções para `shadow` e `published` são rejeitadas com HTTP `422 VALIDATION_ERROR` e `field_errors` contendo `code = issue.code` sempre que `valid === false`.

---

## 11. Linha do Tempo de Eventos da Execução (`RunEvent` — `LV-63`)

Toda execução emite uma sequência append-only e estritamente ordenada de eventos consultáveis via `GET /api/v1/runs/{id}/events` (`listRunEvents`), ordenados em ordem crescente de `seq` (`1, 2, 3, ...`).

### 11.1 Estrutura Canônica (`RunEvent`)

```json
{
  "id": "revt_run_1042_0001",
  "organization_id": "org_atlas_varejo",
  "run_id": "run_1042",
  "seq": 1,
  "at": "2026-11-29T14:00:00Z",
  "type": "run_started",
  "node_id": null,
  "actor": {
    "kind": "trigger",
    "name": "webhook"
  },
  "data": {
    "mode": "shadow",
    "trigger_kind": "webhook",
    "reference": "NFe-080412"
  }
}
```

- **`seq`:** inteiro positivo monotonicamente crescente por `run_id` (iniciando em `1`). Paginação por cursor preserva sempre `ORDER BY seq ASC`.
- **`actor`:** `{ kind: "user" | "system" | "trigger", user_id?: string, name?: string }`.
- **`node_id`:** identificador do nó do grafo quando o evento refere-se a uma etapa, ou `null` para eventos globais de execução (`run_started`, `run_succeeded`, `run_failed`, `run_cancelled`).
- **Redação de segredos:** o campo `data: Record<string, JsonValue>` passa obrigatoriamente por `redactSecretsInJson` (seção 3.2) antes da persistência; valores de variáveis secretas, senhas ou tokens jamais podem constar em `data`.

### 11.2 Catálogo Canônico de Tipos de Evento (`RunEventType` — 18 tipos)

| `type` | `node_id` | Quando é emitido | Campos recomendados em `data` |
| --- | --- | --- | --- |
| `run_started` | `null` | Início da execução (manual, agenda, webhook ou retry). | `mode`, `trigger_kind`, `reference`, `retry_of_run_id?` |
| `step_started` | `<node_id>` | Início de tentativa de uma etapa. | `label`, `attempt` |
| `step_succeeded` | `<node_id>` | Conclusão bem-sucedida da etapa. | `label`, `duration_ms` |
| `step_failed` | `<node_id>` | Falha da etapa após esgotar retentativas (ou falha fatal). | `label`, `error_code`, `error_message` |
| `step_skipped` | `<node_id>` | Etapa ignorada porque todas as arestas de entrada ficaram `inactive`. | `label` |
| `step_retry_scheduled` | `<node_id>` | Nova tentativa agendada com backoff exponencial (apenas leituras/IA/idempotentes). | `attempt`, `next_attempt`, `backoff_seconds` |
| `step_would_execute` | `<node_id>` | Escrita externa suprimida em modo `simulation` ou `shadow`. | `label`, `mode`, `target_system?` |
| `approval_requested` | `<node_id>` | Execução pausada em `gov_approval` aguardando decisão humana. | `approval_id?`, `sla_due_at?`, `suggested_total_cents?` |
| `approval_decided` | `<node_id>` | Decisão humana (`approved` ou `rejected`) registrada na aprovação. | `approval_id?`, `decision`, `summary` |
| `approval_expired` | `<node_id>` | Prazo `sla_due_at` da aprovação expirou sem decisão. | `approval_id?` |
| `quarantine_opened` | `<node_id>` | Linhas retidas na porta `quarantined` com criação de `QuarantineRecord`. | `quarantine_id?`, `quarantined_rows_count` |
| `quarantine_resolved` | `<node_id>` | Operador liberou (`released`) ou descartou (`discarded`) o lote em quarentena. | `quarantine_id?`, `resolution`, `summary` |
| `external_op_uncertain` | `<node_id>` | Efeito externo incerto registrado em `ExternalOp` (`requires_reconciliation`, zero retry cego). | `external_op_id?`, `idempotency_key`, `failure_reason?` |
| `external_op_reconciled` | `<node_id>` | Ação auditada de reconciliação executada (`verify_remote`, `mark_already_committed`, `authorize_single_retry`, `abort`). | `action`, `remote_ref?`, `summary` |
| `budget_exceeded` | `<node_id>` | Custo acumulado ultrapassaria `WorkflowDetail.budget_cap_cents` ou cota mensal de IA. | `budget_cap_cents?`, `accumulated_cost_cents?`, `message?` |
| `run_succeeded` | `null` | Execução encerrada com sucesso (`RunStatus = "succeeded"`). | `duration_ms` |
| `run_failed` | `null` | Execução encerrada por falha (`RunStatus = "failed"`). | `error_code?`, `error_message?` |
| `run_cancelled` | `null` | Execução cancelada por operador (`POST /runs/{id}/cancel`) ou aborto em reconciliação. | `previous_status?`, `reason?` |

---

## 12. Vetores de Conformidade Compartilhados (Frontend ↔ FastAPI)

| Arquivo em `docs/contract-fixtures/` | Escopo | Mínimo exigido | Gerado por |
| --- | --- | --- | --- |
| `expressions.json` | Parser, tipagem, interpolação, `MISSING_REFERENCE`, segredos, segurança | ≥ 40 casos (52 gerados) | `bun run contract:fixtures` |
| `conditions.json` | 11 operadores + aliases do inspetor, precisão decimal `BigInt`, `AND`/`OR` | ≥ 30 casos (36 gerados) | `bun run contract:fixtures` |
| `compiler.json` | Todos os 14 códigos canônicos + grafos válidos em `draft_only`/`shadow`/`published` | ≥ 20 casos (24 gerados) | `bun run contract:fixtures` |
| `engine-scenarios.json` | DAG completo, `skipped`, portas, CSV/JSON/XML NF-e, `shadow_auto`, `BUDGET_EXCEEDED`, `requires_reconciliation` | ≥ 12 cenários (14 gerados) | `bun run contract:fixtures` |
| `node-catalog.json` | 37 subtipos, classificação v1, políticas, JSON Schema de config e `output_schema` padrão | Catálogo completo | `bun run contract:fixtures` |
