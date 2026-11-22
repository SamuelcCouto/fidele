<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# FIDÈLE

Loja online de streetwear feminino, em produção em `fideleoficial.com.br`, de uma cliente em Goiânia. Vende por link de pagamento da InfinitePay e entrega apenas em Goiânia, Aparecida de Goiânia e Trindade — a área é validada por CEP antes de a cobrança existir.

**Não há banco de dados.** O catálogo é um objeto TypeScript estático (`src/data/products.ts`), o carrinho vive no localStorage e o único estado externo é o pedido pendente, guardado no Upstash Redis por 7 dias até o pagamento confirmar.

**Stack**: Next.js 16.3.4 (App Router, Turbopack), React 19, TypeScript strict, CSS Modules com design tokens, vitest (190 testes), Vercel.

**Estrutura**: `src/app` (páginas + rotas de API), `src/components` (cart, layout, product, ui), `src/lib` (regra de negócio e clientes HTTP), `src/config` (área de entrega, desconto, site), `src/data` (catálogo), `src/types` (contratos), `src/styles` (tokens).

Três regras que o código inteiro assume:

- O preço vem sempre do catálogo, nunca do cliente.
- O valor cobrado é o mesmo que a vitrine anuncia. O desconto da loja mora só em `src/config/promo.ts` e passa por `salePriceInCents` na tela e no checkout. Anunciar um preço e cobrar outro é propaganda enganosa.
- "Foi pago" só é verdade quando a própria InfinitePay confirma. Nem a URL de retorno nem o corpo do webhook valem como prova.

**Como uma mudança chega aqui**: a cliente valida primeiro no repositório privado `fideleadmin`, que é só a vitrine, com senha e fora do Google. O que ela aprova vem para cá por `cherry-pick`, commit a commit. **Nunca faça merge entre os dois repositórios**: os commits de lá marcados `[NÃO LEVAR PARA PRODUÇÃO]` apagariam as APIs desta loja e a trancariam atrás de senha. Nada vai para a `main` sem a aprovação do desenvolvedor.

Para a arquitetura detalhada, fluxos, gotchas e guia de onde mexer, veja [docs/CODEBASE_MAP.md](docs/CODEBASE_MAP.md).
