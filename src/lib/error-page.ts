export function renderErrorPage(): string {
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <title>Não foi possível carregar esta página — Vértice</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root { color-scheme: light; }
      body {
        font: 14px/1.55 Inter, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        background: #F5F5F3;
        color: #222321;
        display: grid;
        place-items: center;
        min-height: 100vh;
        margin: 0;
        padding: 1.5rem;
      }
      .card {
        max-width: 28rem;
        width: 100%;
        text-align: center;
        padding: 2rem;
        background: #FFFFFF;
        border: 1px solid rgba(34, 35, 33, 0.08);
        border-radius: 24px;
        box-shadow: 0 2px 6px rgba(34, 35, 33, 0.05), 0 14px 36px -6px rgba(34, 35, 33, 0.10);
      }
      .brand {
        display: inline-block;
        font: 700 12px/1 Manrope, Inter, sans-serif;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: #B84A1A;
        background: #F9EDE5;
        padding: 0.35rem 0.75rem;
        border-radius: 999px;
        margin-bottom: 1rem;
      }
      h1 {
        font: 700 1.35rem/1.28 Manrope, Inter, sans-serif;
        letter-spacing: -0.016em;
        margin: 0 0 0.5rem;
        color: #222321;
      }
      p {
        color: #62645F;
        margin: 0 0 1.5rem;
      }
      .actions {
        display: flex;
        gap: 0.625rem;
        justify-content: center;
        flex-wrap: wrap;
      }
      a, button {
        padding: 0.625rem 1.125rem;
        border-radius: 12px;
        font: 600 14px/1.2 Inter, system-ui, sans-serif;
        cursor: pointer;
        text-decoration: none;
        border: 1px solid transparent;
      }
      .primary {
        background: #B84A1A;
        color: #FFFFFF;
      }
      .primary:hover {
        background: #9D3E14;
      }
      .secondary {
        background: #FFFFFF;
        color: #222321;
        border-color: #E5E5E1;
      }
      .secondary:hover {
        background: #F2F2EF;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <span class="brand">Vértice Flow</span>
      <h1>Não foi possível carregar esta página</h1>
      <p>Ocorreu um erro inesperado ao processar sua solicitação. Você pode tentar novamente ou retornar à Central de operações.</p>
      <div class="actions">
        <button class="primary" type="button" onclick="location.reload()">Tentar novamente</button>
        <a class="secondary" href="/inbox">Ir para a Central de operações</a>
      </div>
    </main>
  </body>
</html>`;
}
