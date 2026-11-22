import { formatPrice } from "@/lib/format-price";
import { hasStoreDiscount, salePriceInCents } from "@/lib/pricing";
import s from "./price.module.css";

interface PriceProps {
  /** Preço unitário cheio, do catálogo, em centavos. */
  cents: number;
  quantity?: number;
}

/**
 * Preço da loja. Com promoção ativa, o valor cheio aparece riscado e o com
 * desconto logo depois. O "De … por …" escondido é para o leitor de tela,
 * que não anuncia o risco.
 */
export function Price({ cents, quantity = 1 }: PriceProps) {
  const full = cents * quantity;

  if (!hasStoreDiscount) return <>{formatPrice(full)}</>;

  return (
    <span className={s.price}>
      <s className={s.original}>
        <span className={s.srOnly}>De </span>
        {formatPrice(full)}
      </s>
      <span>
        <span className={s.srOnly}> por </span>
        {formatPrice(salePriceInCents(cents) * quantity)}
      </span>
    </span>
  );
}
