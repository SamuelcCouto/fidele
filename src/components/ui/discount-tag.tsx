import { cn } from "@/lib/cn";
import { discountLabel, hasStoreDiscount } from "@/lib/pricing";
import s from "./discount-tag.module.css";

/**
 * Selo da promoção. Some sozinho quando o desconto da loja é zero.
 *
 * O `className` vai no invólucro, não no selo: quem usa decide onde ele fica
 * (num card, por exemplo, por cima da foto) sem disputar o `position` de que
 * as gotas dependem.
 */
export function DiscountTag({ className }: { className?: string }) {
  if (!hasStoreDiscount) return null;

  return (
    <span className={cn(s.wrap, className)}>
      <span className={s.tag}>{discountLabel}</span>
    </span>
  );
}
