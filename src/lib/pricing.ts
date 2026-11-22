import { STORE_DISCOUNT_PERCENT } from "@/config/promo";

export const hasStoreDiscount = STORE_DISCOUNT_PERCENT > 0;

/** "23% OFF" — o mesmo texto em todo selo, derivado do número da promoção. */
export const discountLabel = `${STORE_DISCOUNT_PERCENT}% OFF`;

/**
 * Preço unitário com o desconto da loja, em centavos inteiros.
 *
 * Sempre por unidade: o total de uma linha é este valor vezes a quantidade,
 * que é como a cobrança soma os itens. Descontar o subtotal já multiplicado
 * arredondaria diferente e o carrinho mostraria um centavo a mais ou a menos
 * do que o cobrado.
 */
export function salePriceInCents(priceInCents: number): number {
  return Math.round((priceInCents * (100 - STORE_DISCOUNT_PERCENT)) / 100);
}
