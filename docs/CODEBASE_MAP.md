---
last_mapped: 2026-11-22T23:57:57Z
total_files: 119
total_tokens: 64163
---

# Mapa do Codebase — FIDÈLE

> Gerado pelo Cartographer em 2026-09-23 e atualizado em 2026-11-22 (desconto da loja, tamanhos esgotados, cobrança com desconto, comprovante do webhook) e em 2026-11-27 (fim da promoção de 23%). Contagens de arquivo e token excluem este próprio mapa. A contagem de testes vem da execução de `npx vitest run`, não de estimativa.

Loja online de streetwear feminino, em produção em `fideleoficial.com.br`. Next.js 16.3.4 (App Router, Turbopack), React 19, TypeScript strict, CSS Modules, hospedada na Vercel. Pagamento pela InfinitePay, entrega só em Goiânia, Aparecida de Goiânia e Trindade.

**Não existe banco de dados.** O catálogo é um objeto TypeScript estático, o carrinho vive no localStorage e o único estado persistido fora do processo é o pedido pendente, guardado no Upstash Redis por 7 dias. Isso explica boa parte das decisões abaixo.

Duas regras que o código inteiro assume:

1. **O preço vem sempre do catálogo do servidor, nunca do cliente** — e o valor cobrado é o mesmo que a vitrine anuncia: o desconto da loja sai de um arquivo só (`src/config/promo.ts`) e passa pela mesma função (`salePriceInCents`) na tela e no checkout.
2. **"Foi pago" só é verdade quando a própria InfinitePay confirma** — nem a URL de retorno nem o corpo do webhook valem como prova.

**Existe um ambiente de validação separado**, o repositório privado `fideleadmin`: só a vitrine, sem servidor, com senha e fora do Google. A cliente aprova lá; a mudança aprovada chega aqui por `cherry-pick`, commit a commit. **Nunca faça merge entre os dois repositórios**: os commits marcados `[NÃO LEVAR PARA PRODUÇÃO]` apagariam as APIs desta loja e a trancariam atrás de senha.

## Visão geral do sistema

```mermaid
graph TB
    subgraph Navegador
        Vitrine[Vitrine e página de produto<br/>pré-renderizadas]
        Carrinho[Carrinho<br/>localStorage]
    end

    subgraph "Servidor Next.js (Vercel)"
        Checkout[POST /api/checkout]
        Entrega[POST /api/entrega]
        Webhook[POST /api/webhooks/infinitepay]
        Retorno[/pedido/confirmado/]
        Catalogo[(Catálogo estático<br/>src/data/products.ts)]
    end

    subgraph Externos
        IP[InfinitePay<br/>links + payment_check]
        ViaCEP[ViaCEP]
        Redis[(Upstash Redis<br/>pedido pendente, TTL 7d)]
        Resend[Resend<br/>e-mail da ordem]
    end

    Vitrine --> Carrinho
    Carrinho --> Entrega
    Carrinho --> Checkout
    Entrega --> ViaCEP
    Checkout --> Catalogo
    Checkout --> ViaCEP
    Checkout --> Redis
    Checkout --> IP
    IP -->|redireciona o comprador| Retorno
    IP -->|notificação não assinada| Webhook
    Webhook -->|confirma de volta| IP
    Webhook --> Redis
    Webhook --> Resend
    Retorno --> Redis
    Retorno --> IP
```

## Estrutura de diretórios

```
src/
├── app/                      App Router: páginas e rotas de API
│   ├── api/checkout/         Cria a cobrança — o arquivo mais sensível do projeto
│   ├── api/entrega/          Consulta de CEP durante a digitação, sem criar cobrança
│   ├── api/webhooks/infinitepay/   Confirmação assíncrona de pagamento
│   ├── [slug]/               Página de produto (uma URL por produto+cor)
│   ├── busca/                Resultados de busca (dinâmica, lê searchParams)
│   ├── pedido/confirmado/    Retorno do checkout
│   ├── layout.tsx            Fontes, tema, header/footer, CartProvider
│   ├── error.tsx / not-found.tsx / globals.css / status.module.css
│   └── icon.png, favicon.ico Ícones da aba (convenção de arquivo do Next)
├── components/
│   ├── cart/                 Gaveta, CEP, dados do comprador, limpeza pós-pagamento
│   ├── layout/               Header, footer, menu mobile, busca, tema, fundo animado
│   ├── product/             Card, grade, galeria, seletor de cor/tamanho
│   └── ui/                   Button, Modal, Icons, SectionTitle, Price, DiscountTag
├── config/
│   ├── delivery.ts           Cidades atendidas + normalização de acento
│   ├── promo.ts              Percentual do desconto da loja (0 = sem promoção)
│   └── site.ts               Identidade, WhatsApp, rotas do checkout
├── contexts/cart-context.tsx Carrinho via useSyncExternalStore
├── data/
│   ├── products.ts           O CATÁLOGO — fonte de verdade de preço e estoque
│   └── faq.ts                Conteúdo consumido por components/layout/mobile-menu.tsx
├── lib/                      Regra de negócio e clientes HTTP artesanais
├── styles/                   tokens.css (57 tokens) + reset.css
└── types/                    Contratos: product, cart, checkout, delivery
tests/                        16 arquivos, 190 testes (vitest, ambiente node)
public/img/                   Fotos do catálogo (padrão: {produto}{n}.jpg) + drips*.svg (máscaras das gotas)
```

## Guia de módulos

### Catálogo e domínio

**Entrada**: `src/data/products.ts` → `src/lib/catalog.ts`

| Arquivo | Propósito |
|---|---|
| `src/data/products.ts` | 7 produtos → 13 combinações produto×cor (13 cards na vitrine). Comentários in-line funcionam como changelog editorial das decisões da cliente. |
| `src/types/product.ts` | `Product`, `ProductColor`, `Size`; helpers `findColor`, `isSoldOut`, `isColorSoldOut`, `colorCover`, `hasColorChoice`. |
| `src/lib/catalog.ts` | `getProduct`, `resolveSlug`, `catalogItems`, `catalogSlugs`, `searchCatalog`. Única implementação de "produto+cor vira card, URL e resultado de busca". |
| `src/lib/slugify.ts` | NFD + remoção de diacríticos. Slug nunca é escrito à mão — é derivado do nome. |
| `src/lib/format-price.ts` | Centavos → BRL; parcela arredondada para baixo, sobra na última. |
| `src/config/promo.ts` | `STORE_DISCOUNT_PERCENT`: o único lugar do desconto. `0` desliga preço riscado, selos, gotas, faixa e cobrança com desconto de uma vez. **Hoje é 0**: os 23% valeram de 2026-11-22 a 2026-11-27. |
| `src/lib/pricing.ts` | `salePriceInCents` (arredonda por unidade), `hasStoreDiscount`, `discountLabel` (ex.: "23% OFF"). Usado pela vitrine, pelo carrinho e pelo checkout. |

**Catálogo atual** (verificado item a item; sem promoção, o preço da tabela é o cobrado):

| id | Nome | Preço | Cores |
|---|---|---|---|
| `regata` | Regata Orvalho | R$ 130,00 | Branco |
| `polo` | Polo Florescer | R$ 155,00 | Rosa |
| `despertar` | Regata Despertar | R$ 115,00 | Branco |
| `marco` | Camisa Marco 23 | R$ 115,00 | Cinza, Branco |
| `essencia` | Camisa Essência | R$ 115,00 | Branco, Preto, Bege |
| `eva` | Regata Eva | R$ 100,00 | Preto, Cinza, Bege, Terracota |
| `ciclo` | Regata Ciclo | R$ 100,00 | Marrom |

**Modelo de dados**: o preço mora no **produto** (todas as cores custam igual); o estoque mora na **cor** (`ProductColor.soldOut?: Size[]`), porque acaba por cor — a Marco 23 perdeu o G cinza e manteve o G branco. `soldOut` é lista editada à mão: não desconta em venda nem repõe sozinha. O desconto não mora no catálogo: `priceInCents` é sempre o preço cheio, e o desconto é aplicado na hora de exibir e de cobrar.

**URLs**: produto de cor única → `/{id}`. Produto multi-cor → `/{id}` (resolve para `colors[0]`) **e** `/{id}-{cor}` para cada cor. `resolveSlug` aceita as duas formas, o que mantém link antigo e resultado de busca indexado funcionando.

### Backend: checkout, entrega e webhook

| Arquivo | Propósito |
|---|---|
| `src/app/api/checkout/route.ts` | CSRF → rate limit → zod → catálogo → esgotado → CEP → Redis → InfinitePay. Cobra `salePriceInCents(priceInCents)`, o mesmo valor da vitrine; o pedido salvo para a separação leva o mesmo preço. |
| `src/app/api/entrega/route.ts` | Mesma checagem de área, sem criar cobrança. Todos os desfechos de negócio devolvem 200 com um `status` no corpo. |
| `src/app/api/webhooks/infinitepay/route.ts` | Recebe a notificação e confirma com a InfinitePay antes de acreditar. |
| `src/lib/infinitepay.ts` | Cliente de `/links` e `/payment_check`. Sem header de auth — o `handle` identifica o vendedor e vai no corpo. Timeout 10s. |
| `src/lib/infinitepay-hosts.ts` | Allowlist de domínio (anti open-redirect). |
| `src/lib/receipt-url.ts` | Sanitiza o `receipt_url`, venha ele pela querystring do retorno ou pelo corpo do webhook (vira link no e-mail da loja). |
| `src/lib/request-guard.ts` | Anti-CSRF: Content-Type `*/json` (415) + Origin igual ao Host (403). |
| `src/lib/rate-limit.ts` | Janelas múltiplas por identidade, em memória. |
| `src/lib/cep.ts` | ViaCEP com cache de 24h e timeout de 6s; distingue "CEP não existe" de "não deu para consultar". |
| `src/config/delivery.ts` | Goiânia, Aparecida de Goiânia, Trindade (GO), comparadas sem acento. |
| `next.config.ts` | CSP, cabeçalhos de segurança, `no-store` em `/api/*`. |

**Ordem das checagens no checkout** — deliberada, do mais barato ao mais caro e irreversível:

| # | Checagem | Falha |
|---|---|---|
| 1 | CSRF (`rejectCrossSiteRequest`) | 415 ou 403 |
| 2 | Rate limit por IP | 429 + `Retry-After` |
| 3 | Corpo é JSON | 400 |
| 4 | Schema zod | 400 |
| 5 | Produto existe no catálogo | 400 |
| 6 | Tamanho pertence ao produto | 400 |
| 7 | Cor pertence ao produto | 400 |
| 8 | Item não está esgotado | **409** |
| 9 | CEP resolve a um endereço | 400 |
| 10 | Endereço está na área | **422** (com `city`/`uf` no corpo) |
| 11 | Consulta de CEP falhou | **503** |
| 12 | Salvar pedido pendente no Redis | **não falha a requisição** — só loga |
| 13 | Criar cobrança na InfinitePay | 503 se a InfinitePay devolveu 429; senão 500 |

CSRF vem antes do rate limit de propósito: um ataque cross-site chega de muitas vítimas, cada uma com cota de IP intacta, então checar origem depois do limitador não protegeria nada. A chamada à InfinitePay é a última porque é a única com efeito colateral irreversível — cria fatura de verdade na conta da loja.

**Limites por rota**: checkout 5/min + 20/h · entrega 30/min + 200/h · webhook 60/min. Se qualquer janela estoura, **nenhuma é consumida** — senão bater no limite curto queimaria crédito do longo.

### Notificação de pedido (ordem de serviço)

| Arquivo | Propósito |
|---|---|
| `src/lib/kv.ts` | Cliente REST do Upstash. Comando Redis como array JSON no corpo, timeout 8s. |
| `src/lib/pending-orders.ts` | Chave `pending-order:{orderNsu}`, TTL 7 dias. |
| `src/lib/orders.ts` | Lê o pedido pendente e dispara o e-mail. **Nunca lança** — só loga. |
| `src/lib/email.ts` | Monta o HTML e envia pelo Resend. Escapa todo campo vindo do cliente. |
| `src/lib/order-message.ts` | Mesmos dados em texto puro, para o botão de WhatsApp. |
| `src/lib/phone.ts` | Dígitos (corta em 11), validação (10 ou 11) e máscara. |

Toda a cadeia é *best-effort* por decisão: Redis fora do ar, Resend fora do ar ou variável ausente **degradam** o fluxo (o aviso não sai) mas nunca quebram a venda nem a resposta ao webhook. Não há fila de retentativa — se o e-mail falhar, o único rastro é o log.

**Estado atual**: o código está em produção mas **inerte até as variáveis do Upstash e do Resend serem configuradas** na Vercel.

### Front-end: páginas e carrinho

| Arquivo | Propósito |
|---|---|
| `src/app/layout.tsx` | Fontes via `next/font`, script de tema inline antes da pintura, `CartProvider`. |
| `src/app/[slug]/page.tsx` | Produto. `generateStaticParams` pré-renderiza todo slug de `catalogSlugs()`. |
| `src/contexts/cart-context.tsx` | `useCart()`: itens, totais (cheio, com desconto e `cartSavingsInCents`), mutações, estado da gaveta. O item guarda o preço cheio; o desconto entra ao somar, por unidade, como o checkout cobra. |
| `src/lib/cart-storage.ts` | localStorage como fonte da verdade + `useSyncExternalStore`. |
| `src/components/cart/cart-drawer.tsx` | Gaveta: itens → CEP → dados → total com "você economiza" → botão. |
| `src/components/ui/price.tsx` | Preço cheio riscado + preço com desconto (texto "De/por" só para leitor de tela). Sem desconto, mostra só o preço. Usado em card, produto, carrinho e busca. |
| `src/components/ui/discount-tag.tsx` | Selo rosa com o percentual (ex.: "23% OFF") e gotas (máscara `public/img/drips-tag.svg`). Some sozinho com o desconto em 0. |
| `src/components/cart/delivery-check.tsx` | Consulta ao completar 8 dígitos; exporta o type guard `canCheckout`. |
| `src/components/cart/customer-details.tsx` | Nome, WhatsApp, rua, número, complemento. Emite objeto válido ou `null`. |
| `src/components/product/add-to-cart.tsx` | Seletor de cor/tamanho, estado de esgotado, modal de confirmação. |
| `src/components/product/product-gallery.tsx` | Trilha de miniaturas ao lado da foto, inclusive em mobile. |
| `src/components/product/selected-color.tsx` | Contexto que liga galeria e seletor sem tornar a página um Client Component. |

**Renderização por rota**:

| Rota | Tipo | Por quê |
|---|---|---|
| `/` | Estática | Sem dado de request |
| `/[slug]` | SSG | `generateStaticParams()` sobre `catalogSlugs()` |
| `/busca` | Dinâmica | Lê `searchParams` |
| `/pedido/confirmado` | Dinâmica | Lê `searchParams` + consulta a InfinitePay por request |

Nenhuma página usa `export const dynamic`, `revalidate` ou `runtime` — a classificação decorre só do uso de `generateStaticParams` e da leitura de `searchParams`.

### Casca visual e design system

`src/styles/tokens.css` reúne **57 tokens** em `:root` — superfícies (7), marca (5), texto sobre rosa (2), estado (1), efeitos (5), espaçamento em escala de 4px (11), layout (2), raio (8), transição (2), camadas (9), tipografia (5).

O tema claro sobrescreve **exatamente 7**: `--bg`, `--bg-elev`, `--footer-bg`, `--cream`, `--muted`, `--line`, `--hover-tint`. Marca, espaçamento, raio, sombra, z-index e tipografia não mudam. `--on-pink` e `--on-pink-deep` **não invertem** de propósito: o fundo continua rosa, então o contraste tem de continuar o mesmo.

Camadas: `--z-base` 1 < `--z-background` 2 < `--z-content` 10 < `--z-promo` 40 < `--z-header` 100 < `--z-drawer-scrim` 999 < `--z-drawer` 1000 < `--z-dropdown` 2000 < `--z-modal` 10000.

Breakpoints **não** são tokens — `var()` não funciona dentro de `@media`, então `768px` e `1024px` aparecem literalmente nos módulos CSS. `--bp-mobile`/`--bp-tablet` existem só como comentário documental.

**Gotas da promoção** (só existem com desconto ativo): o rosa "derretendo" da faixa do topo, do selo da abertura e do `DiscountTag` é um `::before`/`::after` com `background: var(--pink)` recortado por `mask: url("/img/drips*.svg")`. A cor continua vindo do token, e o SVG é só o formato. A faixa usa um `div` irmão (`.promoDrips`, altura zero) porque a própria faixa rola de lado e cortaria o que passasse da borda. Também dependem do desconto o preço dos cards em rosa (`.onSale`; sem promoção, creme) e a margem que reserva espaço às gotas do selo na página do produto (`.withTag`).

## Fluxos de dados

### Compra, do clique ao pagamento

```mermaid
sequenceDiagram
    participant C as Comprador
    participant D as CartDrawer
    participant E as /api/entrega
    participant K as /api/checkout
    participant V as ViaCEP
    participant R as Redis
    participant I as InfinitePay

    C->>D: digita o CEP (8 dígitos)
    D->>E: POST {cep}
    E->>V: consulta
    V-->>E: cidade/UF
    E-->>D: 200 {status: "deliverable"}
    Note over D: só agora o formulário de dados é renderizado
    C->>D: nome, WhatsApp, rua, número
    C->>D: Finalizar Compra
    D->>K: POST {items, cep, customer}
    Note over K: CSRF → rate limit → zod →<br/>catálogo → esgotado → CEP
    K->>V: reconsulta (a decisão que vale)
    K->>R: savePendingOrder (best-effort)
    K->>I: POST /links (preço do catálogo, com o desconto se houver)
    I-->>K: url do checkout
    K-->>D: {checkoutUrl, orderNsu}
    D->>C: redireciona para a InfinitePay
```

### Confirmação de pagamento

```mermaid
sequenceDiagram
    participant I as InfinitePay
    participant W as /api/webhooks/infinitepay
    participant R as Redis
    participant S as Resend
    participant P as /pedido/confirmado
    participant C as Comprador

    I->>W: POST (corpo NÃO assinado)
    Note over W: o corpo só diz QUAL cobrança conferir
    W->>I: payment_check
    I-->>W: {success, paid, amount...}
    alt pago
        W->>R: getPendingOrder
        R-->>W: itens, endereço, contato
        W->>S: e-mail da ordem de serviço
        W-->>I: 200 {paid: true}
    else não pago ou forjado
        W-->>I: 200 {paid: false}
    end

    I->>C: redireciona para /pedido/confirmado
    P->>I: payment_check (de novo, independente)
    P->>R: getPendingOrder (só para o botão de WhatsApp)
    P-->>C: status + ClearCartOnPaid quando pago
```

O webhook devolve **400 apenas quando a própria consulta à InfinitePay falha** — aí a retentativa faz sentido. Corpo ilegível ou fora do contrato devolve 200, porque retentativa não conserta.

## Variáveis de ambiente

| Variável | Onde é lida | Se faltar |
|---|---|---|
| `INFINITEPAY_HANDLE` | `lib/infinitepay.ts` | Checkout devolve 500 genérico. **Sem ela a loja não vende.** |
| `NEXT_PUBLIC_BASE_URL` | `lib/base-url.ts` | Cai para `VERCEL_URL`, depois `localhost:3000`. |
| `UPSTASH_REDIS_REST_URL` | `lib/kv.ts` | Pedido pendente não é salvo; venda segue, aviso não sai. |
| `UPSTASH_REDIS_REST_TOKEN` | `lib/kv.ts` | Idem. |
| `RESEND_API_KEY` | `lib/email.ts` | E-mail não é enviado; erro só no log. |
| `ORDER_NOTIFICATION_EMAIL` | `lib/email.ts` | Idem. |
| `ORDER_EMAIL_FROM` | `lib/email.ts` | Opcional — cai para `FIDÈLE <onboarding@resend.dev>`. |
| `NODE_ENV` | `next.config.ts` | Controla `unsafe-eval`, `ws:` e `upgrade-insecure-requests` na CSP. |

## Convenções

- **Server Component por padrão.** `"use client"` só onde há estado, efeito, contexto ou API de navegador. As páginas são server; a interatividade vive em componentes-folha.
- **Derivar, não sincronizar.** Em vez de zerar estado num `useEffect` quando a dependência muda, o valor exibido é recalculado a cada render. Aparece na galeria (foto ativa), no seletor de tamanho (`activeSize`) e na busca do header (`useMemo`).
- **Clientes HTTP artesanais.** InfinitePay, Upstash, Resend e ViaCEP são chamados com `fetch` + zod, sem SDK. Toda resposta é validada mesmo em 200: um corpo fora do contrato é tão quebrado quanto um 500.
- **Dinheiro em centavos, inteiro.** Nunca string, nunca float.
- **Preço exibido sempre pelo componente `Price`**, nunca com `formatPrice(priceInCents)` direto na tela: é ele que aplica o desconto. Um `formatPrice` solto mostraria o preço cheio como se fosse o atual.
- **Slug derivado do nome**, nunca escrito à mão.
- **Tokens de design em vez de valores crus.**
- **Comentário explica o porquê, não o quê.** O código é denso em comentários que registram decisões, bugs anteriores e pedidos da cliente — é a memória do projeto.
- **A primeira foto de cada cor é sempre a peça sozinha** (vira a capa na vitrine); fotos com modelo vêm depois.
- **Nome de arquivo de foto nunca é reaproveitado.** Ao trocar uma foto, a nova recebe o próximo número livre — reaproveitar o número já causou apagar a foto errada.
- **Testes em português**, estilo BDD, ambiente `node`. Componentes não têm teste — só a lógica de `src/lib` e as rotas.

## Gotchas

**Segurança**

- O **webhook não é assinado**. Quem descobrir a URL pode postar "pedido X foi pago". Por isso o corpo serve só para saber qual cobrança conferir, e `checkPayment()` é a única fonte de verdade.
- O `receiptUrl` é o **único campo que vem do corpo da notificação**, não da consulta — todos os outros valores gravados saem da resposta de `payment_check`. Por isso ele passa por `safeReceiptUrl` na borda do webhook: sem isso, quem forjasse uma notificação de um pedido realmente pago mandaria a loja para qualquer site com a cara de comprovante. A tela de retorno sanitiza o mesmo campo, vindo da querystring.
- O **rate limit é por instância**, em memória. Na Vercel cada instância serverless tem a sua, e ela some quando hiberna. Encarece o abuso, não o impede — a proteção completa seria o firewall da Vercel, ainda não configurado.
- `getProduct` usa `Object.hasOwn` porque `productsData["__proto__"]` devolvia `Object.prototype`, que é truthy e derrubava rota pública com 500.
- O anti-CSRF existe porque a rota aceitava `text/plain`: um formulário em outro site transformava cada visitante numa cobrança nova, com IP próprio, contornando o limitador.
- `escapeHtml` no e-mail: nome, rua e complemento vêm do comprador e viram HTML no corpo da mensagem.
- `isInfinitePayUrl` compara com o ponto explícito (`.${host}`) — sem ele, `infinitepay.io.site-do-golpe.com` passaria.
- A CSP é **sem nonce**, deliberadamente — nonce forçaria render dinâmico em todas as páginas e mataria o pré-render estático. A decisão se inverte no dia em que existir conteúdo escrito por um usuário e lido por outro.

**Comportamento**

- `firstParam` existe porque `?q=a&q=b` chega como array e o `.trim()` seguinte derrubava a busca com 500.
- O ViaCEP sinaliza CEP inexistente com `erro` ora booleano `true`, ora string `"true"` — a checagem é por presença do campo.
- `payment_check` responde só `{"success": false}` quando a cobrança não existe, sem o campo `paid`. Exigir `paid` fazia o webhook devolver 400 e a InfinitePay reenviar sem fim.
- `getCartSnapshot` precisa devolver a **mesma referência** enquanto o dado não muda, senão `useSyncExternalStore` renderiza em laço.
- Em `updateCart`, a ordem das duas últimas atribuições é sutil e proposital: `cachedRaw` recebe o que **está** no storage e `cachedCart` recebe `next`. Se a escrita falhar (cota, aba anônima), o guard de `getCartSnapshot` compara igual e por isso o valor em memória sobrevive em vez de ser sobrescrito pelo storage velho.
- Trocar de cor **não reseta** o tamanho no estado: `selectedSize` continua lá, mas `activeSize` deriva para `null` se aquele tamanho estiver esgotado na cor nova. Se ainda existir, a seleção persiste.
- Carrinho salvo antes de existir cor é descartado na primeira leitura — melhor perder o item que enviar pedido sem cor.
- `ClearCartOnPaid` chama `clearCart` direto do módulo, não do contexto: a referência do contexto muda a cada render e o efeito rodaria em laço.
- `webhook_url` é omitido quando a loja não é publicamente alcançável (`localhost`).
- O dropdown da busca usa `onMouseDown` com `preventDefault()` para o clique no resultado disparar antes do `onBlur` fechar a lista.
- A faixa do topo usa `justify-content: safe center`. Com `center` puro, no celular a primeira mensagem (a da promoção) ficava cortada à esquerda, fora do alcance da rolagem.
- As gotas penduradas em `::after` ficam fora do fluxo: a margem de baixo de quem as carrega reserva o espaço delas. Diminuir a margem faz as gotas cobrirem a linha de baixo (o parcelamento, na página do produto).
- O alias `@/*` está declarado **duas vezes**: `tsconfig.json` e `vitest.config.ts`. Mudar num sem mudar no outro quebra os testes.
- `AGENTS.md` é reescrito pelo `next dev`. O bloco entre os marcadores volta sozinho; commitá-lo junto mantém a árvore limpa.
- O `README.md` ainda é o boilerplate do `create-next-app` — não descreve este projeto. A documentação real vive em `AGENTS.md` e neste mapa.

**Negócio**

- Não existe controle de estoque. `soldOut` é lista manual, editada quando a loja avisa.
- **Anunciar um preço e cobrar outro é propaganda enganosa.** Vitrine, carrinho e checkout têm de usar o mesmo `salePriceInCents`, com o mesmo arredondamento por unidade. Um teste em `checkout-route.test.ts` fixa R$ 88,55 para a Marco 23 enquanto o desconto for 23%. Ao mudar o percentual, mude também no repositório de validação.
- Pedido fora da área não é recusado de vez: vira convite para o WhatsApp, onde a dona avalia caso a caso. O mesmo vale quando o ViaCEP está fora do ar.
- Não existe histórico de pedidos. O registro de verdade é o painel da InfinitePay; o Redis só guarda o rascunho por 7 dias.

## Suíte de testes

**190 testes em 16 arquivos**, confirmados por execução de `npx vitest run` (não por estimativa). Ambiente `node`, sem jsdom. Sem a promoção de 23%, 6 deles ficam pulados: são os que fixam os valores com desconto (`it.runIf`).

A rede é isolada por substituição total do `fetch` global (`vi.stubGlobal`), revertida com `vi.unstubAllGlobals()` entre casos. **Nenhum teste cria cobrança real**, com três camadas de garantia:

1. O mock de `checkout-route.test.ts` roteia por substring da URL e **lança erro em URL inesperada** — uma chamada não prevista quebra o teste em vez de escapar silenciosamente.
2. O helper `criouCobranca()` afirma que a InfinitePay nem chegou a ser chamada nos casos de rejeição.
3. Credenciais reais não existem no ambiente de teste — `INFINITEPAY_HANDLE` é `"loja-de-teste"` e as variáveis do Upstash ficam ausentes de propósito, o que de quebra exercita o caminho de tolerância a falha do Redis.

| Arquivo | Testes | Cobre |
|---|---:|---|
| `checkout-route.test.ts` | 50 | Adulteração de preço, cobrança com desconto, esgotado, CSRF, área de entrega, limitador |
| `catalog.test.ts` | 28 | Slugs, vitrine, busca, chaves herdadas de Object |
| `delivery.test.ts` | 14 | Área de entrega |
| `cep.test.ts` | 13 | ViaCEP e suas inconsistências |
| `receipt-url.test.ts` | 13 | Allowlist de domínio |
| `phone.test.ts` | 11 | Máscara e validação |
| `format-price.test.ts` | 8 | Moeda e integridade dos preços do catálogo |
| `rate-limit.test.ts` | 8 | Janelas múltiplas |
| `pricing.test.ts` | 8 | Desconto: arredondamento por unidade, rótulo, valores fixos com 23% |
| `webhook-route.test.ts` | 12 | Notificação forjada, laço de retentativa, comprovante forjado |
| `email.test.ts` | 6 | Resend, escape de HTML |
| `search-params.test.ts` | 5 | Parâmetro repetido |
| `kv.test.ts` | 5 | Comandos do Upstash |
| `orders.test.ts` | 4 | Disparo do e-mail |
| `pending-orders.test.ts` | 4 | Chave e TTL |
| `order-message.test.ts` | 1 | Texto do WhatsApp |

Três testes trazem o marcador `// Regressão:` e documentam bugs que já derrubaram o site: `__proto__` como id de produto, `?q=a&q=b` quebrando a busca, e `payment_check` sem o campo `paid` causando retentativa infinita.

## Guia de navegação

**Adicionar ou alterar um produto** → `src/data/products.ts`. Fotos em `public/img/` com o padrão `{produto}{n}.jpg`, novo número sempre livre. A primeira foto de cada cor é a capa.

**Marcar tamanho como esgotado** → `soldOut` na cor em `src/data/products.ts`. UI e servidor leem daí.

**Mudar preço** → `priceInCents` em `src/data/products.ts`, em centavos, sempre o preço cheio. O preço com desconto e o parcelamento são derivados.

**Ligar, mudar ou encerrar a promoção** → `STORE_DISCOUNT_PERCENT` em `src/config/promo.ts` (`0` encerra). Vitrine, selos, faixa do topo, carrinho e cobrança mudam juntos. Mude também no repositório de validação, e confira os testes de `pricing.test.ts` e `checkout-route.test.ts` que fixam os valores de 23%: eles são pulados quando o percentual muda.

**Mudar a área de entrega** → `src/config/delivery.ts`. Vale para o carrinho e para o checkout ao mesmo tempo.

**Mexer na regra do checkout** → `src/app/api/checkout/route.ts`. A ordem das checagens é deliberada: leia os comentários antes de reordenar.

**Alterar o e-mail da ordem de serviço** → `src/lib/email.ts` (HTML) e `src/lib/order-message.ts` (texto do WhatsApp). Ambos leem o mesmo `PendingOrder`.

**Adicionar campo ao pedido** → `src/types/checkout.ts` (contrato) → schema zod em `checkout/route.ts` → `src/lib/pending-orders.ts` (o que é guardado) → `customer-details.tsx` (formulário) → `email.ts`/`order-message.ts` (saída).

**Mexer em cor, espaçamento ou fonte** → `src/styles/tokens.css`. Nunca escrever o valor cru no módulo do componente.

**Adicionar página** → pasta em `src/app/`. Server Component por padrão.

**Rodar e validar** → `npm run dev`, `npm run lint` (`--max-warnings 0`: warning quebra), `npm run typecheck`, `npx vitest run`, `npm run build`.
