import { describe, expect, it } from "vitest";
import { STORE_DISCOUNT_PERCENT } from "@/config/promo";
import { allProducts } from "@/lib/catalog";
import { formatInstallments } from "@/lib/format-price";
import { discountLabel, salePriceInCents } from "@/lib/pricing";

describe("desconto da loja", () => {
  it("fica entre 0 e 99%", () => {
    expect(STORE_DISCOUNT_PERCENT).toBeGreaterThanOrEqual(0);
    expect(STORE_DISCOUNT_PERCENT).toBeLessThan(100);
  });

  it("o selo usa o mesmo número da promoção", () => {
    expect(discountLabel).toBe(`${STORE_DISCOUNT_PERCENT}% OFF`);
  });

  it("todo preço do catálogo vira centavo inteiro e nunca passa do cheio", () => {
    for (const product of allProducts()) {
      const sale = salePriceInCents(product.priceInCents);
      expect(Number.isInteger(sale), product.id).toBe(true);
      expect(sale, product.id).toBeGreaterThan(0);
      expect(sale, product.id).toBeLessThanOrEqual(product.priceInCents);
    }
  });

  // Os valores que a cliente vê na vitrine. Se o cálculo mudar, quebra aqui
  // antes de aparecer um preço diferente do anunciado.
  it.runIf(STORE_DISCOUNT_PERCENT === 23).each([
    [13000, 10010],
    [15500, 11935],
    [11500, 8855],
    [10000, 7700],
  ])("com 23%%, %i centavos viram %i", (cheio, comDesconto) => {
    expect(salePriceInCents(cheio)).toBe(comDesconto);
  });

  it.runIf(STORE_DISCOUNT_PERCENT === 23)(
    "o parcelamento sai do preço com desconto",
    () => {
      const texto = formatInstallments(salePriceInCents(11500));
      // O Intl usa espaço não-quebrável entre "R$" e o número.
      expect(texto.replace(/ /g, " ")).toBe(
        "ou 3x de R$ 29,51 sem juros",
      );
    },
  );
});
