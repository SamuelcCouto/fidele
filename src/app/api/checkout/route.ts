import { NextResponse } from "next/server";
import { z } from "zod";
import { DELIVERY_AREA_LABEL, isDeliverable } from "@/config/delivery";
import { checkoutRoutes } from "@/config/site";
import { getProduct } from "@/lib/catalog";
import { getBaseUrl, isPubliclyReachable } from "@/lib/base-url";
import { cepDigits, lookupCep } from "@/lib/cep";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { rejectCrossSiteRequest } from "@/lib/request-guard";
import { formatPrice } from "@/lib/format-price";
import { isValidPhone, phoneDigits } from "@/lib/phone";
import { salePriceInCents } from "@/lib/pricing";
import {
  createPaymentLink,
  InfinitePayError,
  type PaymentLinkItem,
} from "@/lib/infinitepay";
import { savePendingOrder, type PendingOrderItem } from "@/lib/pending-orders";
import {
  MAX_ADDRESS_LENGTH,
  MAX_COMPLEMENT_LENGTH,
  MAX_FIELD_LENGTH,
  MAX_LINE_ITEMS,
  MAX_NAME_LENGTH,
  MAX_NUMBER_LENGTH,
  MAX_QUANTITY_PER_ITEM,
  type CheckoutResponse,
} from "@/types/checkout";
import { findColor, isSoldOut, SIZES } from "@/types/product";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        // Teto de tamanho: id e cor entram nas mensagens de erro, e sem
        // limite um corpo de 200 KB devolvia 200 KB ecoados de volta.
        id: z.string().min(1).max(MAX_FIELD_LENGTH),
        size: z.enum(SIZES),
        color: z.string().min(1).max(MAX_FIELD_LENGTH),
        quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_ITEM),
      }),
    )
    .min(1)
    .max(MAX_LINE_ITEMS),
  cep: z.string().min(8).max(9),
  customer: z.object({
    name: z.string().trim().min(2).max(MAX_NAME_LENGTH),
    // Aceita com ou sem máscara: normalizado com phoneDigits() antes de usar.
    phone: z.string().refine(isValidPhone, "Telefone inválido."),
    street: z.string().trim().min(2).max(MAX_ADDRESS_LENGTH),
    number: z.string().trim().min(1).max(MAX_NUMBER_LENGTH),
    complement: z.string().trim().max(MAX_COMPLEMENT_LENGTH).optional(),
  }),
});

/**
 * Cada chamada bem-sucedida cria uma cobrança na conta da loja, então o teto é
 * apertado: a janela curta corta rajada, a longa corta o gotejamento constante.
 * Um comprador de verdade não passa de duas ou três tentativas.
 */
const CHECKOUT_LIMITS = [
  { limit: 5, windowMs: 60_000 },
  { limit: 20, windowMs: 60 * 60_000 },
];

export async function POST(request: Request) {
  // Antes do limitador: rejeitar requisição forjada de outro site custa
  // duas leituras de cabeçalho e não queima a cota de um cliente real.
  const crossSite = rejectCrossSiteRequest(request);
  if (crossSite) return crossSite;

  const limit = rateLimit(`checkout:${clientIp(request)}`, CHECKOUT_LIMITS);

  if (!limit.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas. Aguarde um instante e tente de novo." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }

  const items: PaymentLinkItem[] = [];
  const orderItems: PendingOrderItem[] = [];

  for (const item of parsed.data.items) {
    const product = getProduct(item.id);

    if (!product) {
      return NextResponse.json(
        { error: `Produto desconhecido: ${item.id}` },
        { status: 400 },
      );
    }

    if (!product.sizes.includes(item.size)) {
      return NextResponse.json(
        { error: `Tamanho ${item.size} indisponível para ${product.name}.` },
        { status: 400 },
      );
    }

    // A cor também é conferida contra o catálogo: aceitar o texto que veio do
    // cliente colocaria uma cor inexistente na ordem de pedido.
    const color = findColor(product, item.color);

    if (!color) {
      return NextResponse.json(
        { error: `Cor ${item.color} indisponível para ${product.name}.` },
        { status: 400 },
      );
    }

    // Esgotado precisa valer aqui, não só no botão desabilitado: a página é
    // estática e fica em cache, então um carrinho salvo antes de a peça
    // acabar — ou um POST direto — chegaria com um tamanho que não existe
    // mais. Cobrar por isso é vender o que não há para entregar.
    if (isSoldOut(color, item.size)) {
      return NextResponse.json(
        {
          error: `${product.name} ${color.name} tamanho ${item.size} está esgotado.`,
        },
        { status: 409 },
      );
    }

    // O preço vem SEMPRE do catálogo. Se viesse do corpo da requisição,
    // bastaria editar o localStorage para comprar qualquer peça por R$ 0,01.
    // É o preço com o desconto da loja (src/config/promo.ts), arredondado por
    // unidade como o carrinho arredonda: o valor cobrado bate centavo por
    // centavo com o anunciado. Anunciar um e cobrar outro é propaganda
    // enganosa.
    const unitPriceInCents = salePriceInCents(product.priceInCents);

    items.push({
      quantity: item.quantity,
      // A InfinitePay também trabalha em centavos, então não há conversão.
      price: unitPriceInCents,
      // `description` é o único campo livre do item: é por ele que a cor e o
      // tamanho chegam até quem vai separar a peça.
      description: `${product.name} — ${color.name} — Tam ${item.size}`,
    });

    orderItems.push({
      name: product.name,
      color: color.name,
      size: item.size,
      quantity: item.quantity,
      priceInCents: unitPriceInCents,
    });
  }

  const totalInCents = items.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );

  // Área de entrega: o carrinho já checa e bloqueia o botão, mas isso é UI —
  // um POST direto passaria por cima. A decisão que vale é esta.
  const cep = cepDigits(parsed.data.cep);
  let address: Awaited<ReturnType<typeof lookupCep>>;

  try {
    address = await lookupCep(cep);

    if (!address) {
      return NextResponse.json(
        { error: "CEP não encontrado." },
        { status: 400 },
      );
    }

    if (!isDeliverable(address.city, address.uf)) {
      return NextResponse.json(
        {
          error: `No momento entregamos apenas em ${DELIVERY_AREA_LABEL}.`,
          city: address.city,
          uf: address.uf,
        },
        { status: 422 },
      );
    }
  } catch (cause) {
    // Sem confirmar a cidade não dá para cobrar: seria vender uma entrega que
    // talvez não exista. O carrinho oferece o WhatsApp nesse caso.
    console.error("[checkout] falha ao verificar o CEP:", cause);
    return NextResponse.json(
      { error: "Não foi possível verificar seu CEP agora." },
      { status: 503 },
    );
  }

  const baseUrl = getBaseUrl();
  const webhookUrl = `${baseUrl}${checkoutRoutes.webhook}`;
  const orderNsu = crypto.randomUUID();
  const { customer } = parsed.data;

  // Best-effort: sem isto a Elivânia não recebe o aviso de separação quando o
  // pagamento cair, mas a venda em si não pode travar por causa do Redis.
  try {
    await savePendingOrder({
      orderNsu,
      createdAt: new Date().toISOString(),
      customer: { name: customer.name, phone: phoneDigits(customer.phone) },
      address: {
        cep,
        street: customer.street,
        number: customer.number,
        complement: customer.complement,
        neighborhood: address.neighborhood,
        city: address.city,
        uf: address.uf,
      },
      items: orderItems,
      totalInCents,
    });
  } catch (cause) {
    console.error(`[checkout] ${orderNsu}: falha ao salvar o pedido pendente:`, cause);
  }

  try {
    const checkoutUrl = await createPaymentLink({
      items,
      orderNsu,
      redirectUrl: `${baseUrl}${checkoutRoutes.return}`,
      // Em desenvolvimento a InfinitePay não alcança a loja: sem webhook, a
      // confirmação fica por conta da tela de retorno.
      webhookUrl: isPubliclyReachable(webhookUrl) ? webhookUrl : undefined,
    });

    // Log sem dados do comprador: vira sumidouro de PII assim que houver
    // endereço e contato no pedido.
    console.info(
      `[checkout] ${orderNsu} — ${items.length} item(ns), total ${formatPrice(totalInCents)}`,
    );

    const response: CheckoutResponse = { checkoutUrl, orderNsu };
    return NextResponse.json(response);
  } catch (cause) {
    console.error(`[checkout] ${orderNsu} falhou:`, cause);

    // Configuração ausente é erro nosso (500); recusa da InfinitePay por
    // payload inválido também — em nenhum dos casos o comprador pode agir.
    // A mensagem devolvida é sempre genérica: detalhe de integração não vaza.
    const status =
      cause instanceof InfinitePayError && cause.status === 429 ? 503 : 500;

    return NextResponse.json(
      { error: "Falha ao gerar o pagamento." },
      { status },
    );
  }
}
