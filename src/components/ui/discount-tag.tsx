import { cn } from "@/lib/cn";
import { discountLabel, hasStoreDiscount } from "@/lib/pricing";
import s from "./discount-tag.module.css";

/** Selo da promoção. Some sozinho quando o desconto da loja é zero. */
export function DiscountTag({ className }: { className?: string }) {
  if (!hasStoreDiscount) return null;

  return <span className={cn(s.tag, className)}>{discountLabel}</span>;
}
