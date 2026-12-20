/**
 * Geradores determinísticos das fixtures:
 * - `docs/contract-fixtures/expressions.json` (>= 40 casos)
 * - `docs/contract-fixtures/conditions.json` (>= 30 casos)
 */

import type { JsonValue } from "@/types/verticeApi";
import {
  evaluateConditions,
  type ConditionCombinator,
  type ConditionGroupResult,
  type ConditionRule,
} from "../conditions";
import {
  evaluateExpression,
  type EvaluateExpressionOptions,
  type ExpressionContext,
  type ExpressionEvalResult,
} from "../expressions";

export interface ExpressionFixtureCase {
  id: string;
  description: string;
  input: {
    template: string;
    context: ExpressionContext;
    options?: EvaluateExpressionOptions;
  };
  expected: ExpressionEvalResult;
}

export interface ExpressionsFixture {
  schema_version: "1.0.0";
  cases: ExpressionFixtureCase[];
}

export interface ConditionFixtureCase {
  id: string;
  description: string;
  input: {
    combinator: ConditionCombinator;
    rules: ConditionRule[];
    context: ExpressionContext;
  };
  expected: ConditionGroupResult;
}

export interface ConditionsFixture {
  schema_version: "1.0.0";
  cases: ConditionFixtureCase[];
}

const BASE_EXPR_CONTEXT: ExpressionContext = {
  trigger: {
    event_id: "evt_001",
    total_cents: 4823075,
    approved: true,
    rejected: false,
    empty_field: null,
    nested: {
      issuer: {
        cnpj: "42108911000180",
        name: "Fornecedor Alfa S/A",
      },
      tags: ["fiscal", "prioritario", "sp"],
      matrix: [
        [10, 20],
        [30, 40],
      ],
    },
    items: [
      { sku: "SKU-001", qty: 10, price_cents: 12500 },
      { sku: "SKU-002", qty: 5, price_cents: 25000 },
    ],
  },
  nodes: {
    src_nfe_xml: {
      invoice_number: "080412",
      total_cents: 4823075,
      billed_qty: 120,
      has_divergence: true,
      metadata: { series: "1", uf: "SP" },
    },
    step_2: {
      category: "divergencia_preco",
      score: 0,
      notes: "",
    },
  },
  vars: {
    EMAIL_CONTROLADORIA: "controladoria@atlasvarejo.com.br",
    TETO_PADRAO_CENTS: 500000,
    ERP_API_TOKEN: "sk_live_secret_987654",
    WEBHOOK_SECRET: "whsec_top_secret_abc",
  },
  secretVarKeys: ["ERP_API_TOKEN", "WEBHOOK_SECRET"],
  run: {
    id: "run_1099",
    mode: "production",
    started_at: "2026-12-01T12:00:00.000Z",
  },
};

function makeExprCase(
  id: string,
  description: string,
  template: string,
  context: ExpressionContext = BASE_EXPR_CONTEXT,
  options?: EvaluateExpressionOptions,
): ExpressionFixtureCase {
  return {
    id,
    description,
    input: {
      template,
      context,
      ...(options !== undefined ? { options } : {}),
    },
    expected: evaluateExpression(template, context, options),
  };
}

export function buildExpressionsFixture(): ExpressionsFixture {
  const cases: ExpressionFixtureCase[] = [
    // 1–10: Raízes e caminhos básicos (preservação de tipo)
    makeExprCase(
      "literal_plain_text",
      "Texto literal sem interpolação permanece inalterado.",
      "Pagamento aprovado",
    ),
    makeExprCase("literal_empty_string", "String vazia resolve como string vazia.", ""),
    makeExprCase(
      "trigger_string_field",
      "Raiz trigger resolve campo string.",
      "{{trigger.event_id}}",
    ),
    makeExprCase(
      "trigger_number_preserved",
      "Referência única preserva tipo numérico inteiro.",
      "{{trigger.total_cents}}",
    ),
    makeExprCase(
      "trigger_bool_true_preserved",
      "Referência única preserva booleano true.",
      "{{trigger.approved}}",
    ),
    makeExprCase(
      "trigger_bool_false_preserved",
      "Referência única preserva booleano false.",
      "{{trigger.rejected}}",
    ),
    makeExprCase(
      "trigger_null_preserved",
      "Referência única a campo null preserva null sem aviso.",
      "{{trigger.empty_field}}",
    ),
    makeExprCase(
      "trigger_nested_object_preserved",
      "Referência única a objeto preserva objeto JSON.",
      "{{trigger.nested.issuer}}",
    ),
    makeExprCase(
      "trigger_nested_array_preserved",
      "Referência única a lista preserva array JSON.",
      "{{trigger.nested.tags}}",
    ),
    makeExprCase(
      "trigger_deep_property",
      "Acesso profundo encadeado com pontos.",
      "{{trigger.nested.issuer.cnpj}}",
    ),

    // 11–18: Índices de array, espaços internos e raízes nodes/vars/run
    makeExprCase(
      "array_index_first",
      "Acesso por índice [0] em lista de strings.",
      "{{trigger.nested.tags[0]}}",
    ),
    makeExprCase(
      "array_index_object_prop",
      "Acesso a propriedade dentro de item de lista.",
      "{{trigger.items[1].sku}}",
    ),
    makeExprCase(
      "array_nested_2d_index",
      "Acesso a índice bidimensional [1][0].",
      "{{trigger.nested.matrix[1][0]}}",
    ),
    makeExprCase(
      "whitespace_ignored_inside_braces",
      "Espaços e tabs internos às chaves são ignorados.",
      "{{   src_nfe_xml.total_cents   }}",
    ),
    makeExprCase(
      "node_output_string",
      "Raiz pelo id do nó resolve propriedade string.",
      "{{src_nfe_xml.invoice_number}}",
    ),
    makeExprCase(
      "node_output_nested",
      "Raiz pelo id do nó com propriedade aninhada.",
      "{{src_nfe_xml.metadata.uf}}",
    ),
    makeExprCase(
      "node_output_zero_preserved",
      "Valor numérico zero preserva tipo number 0.",
      "{{step_2.score}}",
    ),
    makeExprCase(
      "vars_public_string",
      "Raiz vars resolve variável não secreta.",
      "{{vars.EMAIL_CONTROLADORIA}}",
    ),
    makeExprCase(
      "vars_public_number",
      "Raiz vars preserva número em variável pública.",
      "{{vars.TETO_PADRAO_CENTS}}",
    ),
    makeExprCase("run_id_meta", "Raiz run expõe run.id.", "{{run.id}}"),
    makeExprCase("run_mode_meta", "Raiz run expõe run.mode.", "{{run.mode}}"),
    makeExprCase("run_started_at_meta", "Raiz run expõe run.started_at.", "{{run.started_at}}"),

    // 23–29: Interpolação mista (converte para string)
    makeExprCase(
      "mixed_single_var_in_text",
      "Texto misto com uma referência converte resultado em string.",
      "NFe {{src_nfe_xml.invoice_number}} (total {{src_nfe_xml.total_cents}})",
    ),
    makeExprCase(
      "mixed_null_becomes_empty_string",
      "Em interpolação mista, valor null vira string vazia.",
      "Obs:[{{trigger.empty_field}}]",
    ),
    makeExprCase(
      "mixed_missing_ref_becomes_empty_with_warning",
      "Em interpolação mista, referência ausente vira string vazia com aviso.",
      "Ref={{trigger.nao_existe}}!",
    ),
    makeExprCase(
      "mixed_adjacent_interpolations",
      "Duas interpolações adjacentes produzem string concatenada.",
      "{{src_nfe_xml.metadata.uf}}-{{src_nfe_xml.invoice_number}}",
    ),
    makeExprCase(
      "mixed_boolean_and_number",
      "Interpolação mista serializa booleano e número.",
      "ok={{trigger.approved}},score={{step_2.score}}",
    ),
    makeExprCase(
      "mixed_leading_space_forces_string",
      "Espaço literal fora das chaves transforma em interpolação string.",
      " {{src_nfe_xml.total_cents}}",
    ),
    makeExprCase(
      "mixed_object_serializes_json",
      "Interpolação mista de objeto serializa como JSON.",
      "meta={{src_nfe_xml.metadata}}",
    ),

    // 30–35: Referências ausentes e política required + halt_run
    makeExprCase(
      "missing_property_resolves_null_with_warning",
      "Propriedade inexistente resolve como null com aviso MISSING_REFERENCE.",
      "{{src_nfe_xml.campo_inexistente}}",
    ),
    makeExprCase(
      "missing_node_root_resolves_null_with_warning",
      "Nó inexistente no contexto resolve como null com aviso.",
      "{{no_inexistente.campo}}",
    ),
    makeExprCase(
      "array_index_out_of_bounds_null_with_warning",
      "Índice fora dos limites do array resolve como null com aviso.",
      "{{trigger.items[9].sku}}",
    ),
    makeExprCase(
      "missing_required_halt_run_fails",
      "Referência ausente em campo obrigatório com halt_run retorna erro.",
      "{{trigger.campo_obrigatorio}}",
      BASE_EXPR_CONTEXT,
      { required: true, failureMode: "halt_run" },
    ),
    makeExprCase(
      "missing_required_quarantine_returns_null_warning",
      "Referência ausente em campo obrigatório com quarantine resolve null + aviso.",
      "{{trigger.campo_obrigatorio}}",
      BASE_EXPR_CONTEXT,
      { required: true, failureMode: "quarantine" },
    ),
    makeExprCase(
      "missing_mixed_required_halt_run_fails",
      "Referência ausente em interpolação mista obrigatória com halt_run retorna erro.",
      "Doc {{trigger.nao_existe}}",
      BASE_EXPR_CONTEXT,
      { required: true, failureMode: "halt_run" },
    ),

    // 36–39: Variáveis secretas e mascaramento
    makeExprCase(
      "secret_var_masked_by_default",
      "Variável secreta fora de campo de credencial é mascarada como ••••.",
      "{{vars.ERP_API_TOKEN}}",
    ),
    makeExprCase(
      "secret_var_masked_in_mixed_text",
      "Variável secreta em texto misto é mascarada como ••••.",
      "Bearer {{vars.ERP_API_TOKEN}}",
    ),
    makeExprCase(
      "secret_var_allowed_in_credential_field",
      "Variável secreta em campo de credencial (allowSecrets=true) resolve o valor real.",
      "{{vars.ERP_API_TOKEN}}",
      BASE_EXPR_CONTEXT,
      { allowSecrets: true },
    ),
    makeExprCase(
      "vars_root_masks_only_secret_keys",
      "Referência direta à raiz vars mascara chaves secretas e mantém públicas.",
      "{{vars}}",
    ),

    // 40–52: Erros de sintaxe e bloqueio de segurança (EXPRESSION_INVALID)
    makeExprCase("syntax_empty_braces", "Chaves vazias {{}} são inválidas.", "{{}}"),
    makeExprCase(
      "syntax_whitespace_only_braces",
      "Chaves com apenas espaços são inválidas.",
      "{{   }}",
    ),
    makeExprCase(
      "syntax_unclosed_braces",
      "Abertura {{ sem fechamento }} é inválida.",
      "Valor {{trigger.total_cents",
    ),
    makeExprCase(
      "syntax_stray_closing_braces",
      "Fechamento }} sem abertura {{ é inválido.",
      "Valor trigger.total_cents}}",
    ),
    makeExprCase(
      "syntax_nested_braces",
      "Chaves aninhadas {{ {{ a }} }} são inválidas.",
      "{{ {{trigger.event_id}} }}",
    ),
    makeExprCase(
      "syntax_function_call_forbidden",
      "Chamada de função não é permitida.",
      "{{trigger.event_id.toUpperCase()}}",
    ),
    makeExprCase(
      "syntax_arithmetic_forbidden",
      "Operação aritmética não é permitida.",
      "{{trigger.total_cents + 100}}",
    ),
    makeExprCase(
      "syntax_negative_index_forbidden",
      "Índice negativo [-1] não é permitido.",
      "{{trigger.items[-1]}}",
    ),
    makeExprCase(
      "syntax_non_numeric_index_forbidden",
      "Índice textual ['a'] não é permitido.",
      "{{trigger.items['sku']}}",
    ),
    makeExprCase(
      "syntax_double_dot_forbidden",
      "Ponto duplo a..b é inválido.",
      "{{trigger..event_id}}",
    ),
    makeExprCase(
      "security_proto_forbidden",
      "Acesso a __proto__ é proibido.",
      "{{trigger.__proto__}}",
    ),
    makeExprCase(
      "security_constructor_forbidden",
      "Acesso a constructor é proibido.",
      "{{trigger.constructor}}",
    ),
    makeExprCase(
      "security_prototype_forbidden",
      "Acesso a prototype é proibido.",
      "{{src_nfe_xml.prototype.x}}",
    ),
  ];

  return {
    schema_version: "1.0.0",
    cases,
  };
}

const BASE_COND_CONTEXT: ExpressionContext = {
  trigger: {
    amount_cents: 500000,
    decimal_str: "48230.75",
    big_decimal_a: "999999999999999999.01",
    big_decimal_b: "999999999999999999.02",
    negative_val: "-10.50",
    status: "Aprovado",
    description: "Divergência de Preço Unitário na NFe 080412",
    uf: "SP",
    tags: ["fiscal", "urgente", "nfe"],
    allowed_ufs: ["SP", "RJ", "MG"],
    is_active: true,
    is_blocked: false,
    optional_note: null,
    empty_str: "",
    blank_str: "   ",
    empty_list: [],
    empty_obj: {},
    zero_num: 0,
    limit_cents: 500000,
    threshold_str: "48230.7500",
  },
};

function makeCondCase(
  id: string,
  description: string,
  combinator: ConditionCombinator,
  rules: ConditionRule[],
  context: ExpressionContext = BASE_COND_CONTEXT,
): ConditionFixtureCase {
  return {
    id,
    description,
    input: { combinator, rules, context },
    expected: evaluateConditions(rules, combinator, context),
  };
}

export function buildConditionsFixture(): ConditionsFixture {
  const cases: ConditionFixtureCase[] = [
    // 1–8: Igualdade e desigualdade (numérico exato, texto case-sensitive, boolean, null)
    makeCondCase(
      "equals_int_and_string_exact",
      "equals compara número inteiro com string numérica.",
      "AND",
      [{ field: "{{trigger.amount_cents}}", operator: "equals", value: "500000" }],
    ),
    makeCondCase("equals_alias_double_eq", "Alias do inspetor == equivale a equals.", "AND", [
      { field: "{{trigger.amount_cents}}", operator: "==", value: "500000" },
    ]),
    makeCondCase(
      "equals_decimal_trailing_zeros",
      "Strings decimais equivalentes (48230.75 == 48230.7500) são iguais.",
      "AND",
      [
        {
          field: "{{trigger.decimal_str}}",
          operator: "equals",
          value: "{{trigger.threshold_str}}",
        },
      ],
    ),
    makeCondCase(
      "equals_text_case_sensitive_match",
      "Comparação de texto diferencia maiúsculas/minúsculas (match exato).",
      "AND",
      [{ field: "{{trigger.status}}", operator: "equals", value: "Aprovado" }],
    ),
    makeCondCase(
      "equals_text_case_sensitive_mismatch",
      "Comparação de texto falha quando caixa difere (Aprovado != aprovado).",
      "AND",
      [{ field: "{{trigger.status}}", operator: "equals", value: "aprovado" }],
    ),
    makeCondCase(
      "not_equals_alias",
      "Alias != retorna true para textos com caixa diferente.",
      "AND",
      [{ field: "{{trigger.status}}", operator: "!=", value: "aprovado" }],
    ),
    makeCondCase(
      "equals_boolean_true_literal",
      "equals compara boolean true com literal 'true'.",
      "AND",
      [{ field: "{{trigger.is_active}}", operator: "equals", value: "true" }],
    ),
    makeCondCase(
      "not_equals_boolean_false",
      "not_equals compara boolean false com literal 'true'.",
      "AND",
      [{ field: "{{trigger.is_blocked}}", operator: "not_equals", value: "true" }],
    ),
    makeCondCase("equals_null_literal", "equals compara valor null com literal 'null'.", "AND", [
      { field: "{{trigger.optional_note}}", operator: "equals", value: "null" },
    ]),
    makeCondCase(
      "not_equals_null_non_null",
      "not_equals de string não nula contra 'null' retorna true.",
      "AND",
      [{ field: "{{trigger.status}}", operator: "not_equals", value: "null" }],
    ),

    // 11–18: Comparações ordinais exatas (gt, gte, lt, lte) sem float
    makeCondCase(
      "gt_high_precision_decimal_false",
      "Precisão arbitrária: 999999999999999999.01 > .02 é false (sem perda de float).",
      "AND",
      [{ field: "{{trigger.big_decimal_a}}", operator: "gt", value: "{{trigger.big_decimal_b}}" }],
    ),
    makeCondCase(
      "lt_high_precision_decimal_true",
      "Precisão arbitrária: 999999999999999999.01 < .02 é true.",
      "AND",
      [{ field: "{{trigger.big_decimal_a}}", operator: "<", value: "{{trigger.big_decimal_b}}" }],
    ),
    makeCondCase("gte_boundary_equal", "gte na fronteira exata (500000 >= 500000) é true.", "AND", [
      { field: "{{trigger.amount_cents}}", operator: ">=", value: "{{trigger.limit_cents}}" },
    ]),
    makeCondCase(
      "gt_boundary_equal_false",
      "gt na fronteira exata (500000 > 500000) é false.",
      "AND",
      [{ field: "{{trigger.amount_cents}}", operator: ">", value: "{{trigger.limit_cents}}" }],
    ),
    makeCondCase(
      "lte_negative_decimals",
      "lte com decimais negativos (-10.50 <= -2.0) é true.",
      "AND",
      [{ field: "{{trigger.negative_val}}", operator: "<=", value: "-2.0" }],
    ),
    makeCondCase(
      "gt_non_numeric_returns_false",
      "Comparação numérica com texto não numérico retorna false (sem NaN).",
      "AND",
      [{ field: "{{trigger.status}}", operator: "gt", value: "100" }],
    ),
    makeCondCase("lt_null_returns_false", "Comparação numérica com null retorna false.", "AND", [
      { field: "{{trigger.optional_note}}", operator: "lt", value: "100" },
    ]),

    // 18–24: contains, not_contains e in
    makeCondCase(
      "contains_string_case_insensitive",
      "contains em string é case-insensitive.",
      "AND",
      [{ field: "{{trigger.description}}", operator: "contains", value: "preço unitário" }],
    ),
    makeCondCase(
      "contains_alias_ptbr",
      "Alias 'contém' do inspetor funciona igual a contains.",
      "AND",
      [{ field: "{{trigger.description}}", operator: "contém", value: "NFE 080412" }],
    ),
    makeCondCase(
      "not_contains_string_true",
      "not_contains retorna true quando substring não existe.",
      "AND",
      [{ field: "{{trigger.description}}", operator: "not_contains", value: "cancelada" }],
    ),
    makeCondCase(
      "contains_array_member",
      "contains em array verifica pertencimento de elemento.",
      "AND",
      [{ field: "{{trigger.tags}}", operator: "contains", value: "urgente" }],
    ),
    makeCondCase(
      "not_contains_array_absent",
      "not_contains em array retorna true para elemento ausente.",
      "AND",
      [{ field: "{{trigger.tags}}", operator: "not_contains", value: "arquivado" }],
    ),
    makeCondCase(
      "in_comma_separated_list_match",
      "Operador in aceita lista separada por vírgula com espaços.",
      "AND",
      [{ field: "{{trigger.uf}}", operator: "in", value: "RJ, SP, MG" }],
    ),
    makeCondCase(
      "in_comma_separated_list_miss",
      "Operador in retorna false quando valor não consta na lista.",
      "AND",
      [{ field: "{{trigger.uf}}", operator: "in", value: "BA, PE, CE" }],
    ),
    makeCondCase(
      "in_dynamic_array_expression",
      "Operador in aceita array dinâmico via {{...}} no lado direito.",
      "AND",
      [{ field: "{{trigger.uf}}", operator: "in", value: "{{trigger.allowed_ufs}}" }],
    ),

    // 26–32: is_empty / is_not_empty (incluindo bordas 0 e false!)
    makeCondCase("is_empty_null_true", "is_empty retorna true para null.", "AND", [
      { field: "{{trigger.optional_note}}", operator: "is_empty", value: "" },
    ]),
    makeCondCase(
      "is_empty_alias_vazio_blank_str",
      "Alias 'vazio' retorna true para string só com espaços.",
      "AND",
      [{ field: "{{trigger.blank_str}}", operator: "vazio", value: "" }],
    ),
    makeCondCase("is_empty_array_and_object", "is_empty retorna true para [] e {}.", "AND", [
      { field: "{{trigger.empty_list}}", operator: "is_empty", value: "" },
      { field: "{{trigger.empty_obj}}", operator: "is_empty", value: "" },
    ]),
    makeCondCase("is_empty_zero_is_false", "Número 0 NÃO é considerado vazio.", "AND", [
      { field: "{{trigger.zero_num}}", operator: "is_empty", value: "" },
    ]),
    makeCondCase(
      "is_not_empty_false_bool_is_true",
      "Booleano false NÃO é considerado vazio (is_not_empty = true).",
      "AND",
      [{ field: "{{trigger.is_blocked}}", operator: "is_not_empty", value: "" }],
    ),
    makeCondCase(
      "is_not_empty_empty_str_false",
      "is_not_empty retorna false para string vazia.",
      "AND",
      [{ field: "{{trigger.empty_str}}", operator: "is_not_empty", value: "" }],
    ),

    // 32–36: Combinadores AND / OR e erros
    makeCondCase(
      "combinator_and_partial_fail",
      "AND falha quando 1 das 2 condições é falsa.",
      "AND",
      [
        { field: "{{trigger.uf}}", operator: "equals", value: "SP" },
        { field: "{{trigger.amount_cents}}", operator: "gt", value: "900000" },
      ],
    ),
    makeCondCase(
      "combinator_or_one_passes",
      "OR passa quando ao menos 1 condição é verdadeira.",
      "OR",
      [
        { field: "{{trigger.uf}}", operator: "equals", value: "RJ" },
        { field: "{{trigger.amount_cents}}", operator: "gte", value: "500000" },
      ],
    ),
    makeCondCase("combinator_or_all_fail", "OR falha quando todas as condições são falsas.", "OR", [
      { field: "{{trigger.uf}}", operator: "equals", value: "AM" },
      { field: "{{trigger.is_blocked}}", operator: "equals", value: "true" },
    ]),
    makeCondCase(
      "invalid_operator_error",
      "Operador desconhecido retorna CONDITION_INVALID_OPERATOR.",
      "AND",
      [{ field: "{{trigger.uf}}", operator: "regex_match", value: "^SP$" }],
    ),
    makeCondCase(
      "invalid_expression_in_rhs_error",
      "Expressão sintaticamente inválida no lado direito retorna EXPRESSION_INVALID.",
      "AND",
      [{ field: "{{trigger.uf}}", operator: "equals", value: "{{trigger.bad()}}" }],
    ),
  ];

  return {
    schema_version: "1.0.0",
    cases,
  };
}

export function serializeJsonFixture(data: JsonValue | object): string {
  return `${JSON.stringify(data, null, 2)}\n`;
}
