"use client";

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  getCartSnapshot,
  getServerCartSnapshot,
  subscribeCart,
  updateCart,
} from "@/lib/cart-storage";
import { formatPrice } from "@/lib/format-price";
import { salePriceInCents } from "@/lib/pricing";
import type { CartItem } from "@/types/cart";
import type { Size } from "@/types/product";

interface CartContextValue {
  cart: CartItem[];
  addToCart: (item: CartItem) => void;
  removeFromCart: (id: string, size: Size, color: string) => void;
  updateQuantity: (
    id: string,
    size: Size,
    color: string,
    amount: number,
  ) => void;
  cartCount: number;
  /** Já com o desconto da loja — é o que a cliente paga. */
  cartTotalInCents: number;
  cartTotal: string;
  /** Diferença entre o preço cheio e o total. Zero sem promoção. */
  cartSavingsInCents: number;
  isCartOpen: boolean;
  setIsCartOpen: (isOpen: boolean) => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  // O localStorage é a fonte da verdade; o React apenas se inscreve nele.
  // Isso dispensa o efeito de hidratação e a persistência espalhada pelos
  // mutadores, e ainda mantém abas do mesmo navegador em sincronia.
  const cart = useSyncExternalStore(
    subscribeCart,
    getCartSnapshot,
    getServerCartSnapshot,
  );

  const [isCartOpen, setIsCartOpen] = useState(false);

  const addToCart = (newItem: CartItem) => {
    updateCart((current) => {
      const index = current.findIndex(
        (item) =>
          item.id === newItem.id &&
          item.size === newItem.size &&
          item.color === newItem.color,
      );

      if (index < 0) return [...current, newItem];

      const next = [...current];
      // Substitui o item em vez de mutá-lo: o spread acima é raso, então
      // `next[index].quantity += 1` alteraria também o estado anterior.
      next[index] = {
        ...next[index],
        quantity: next[index].quantity + newItem.quantity,
      };
      return next;
    });
  };

  const removeFromCart = (id: string, size: Size, color: string) => {
    updateCart((current) =>
      current.filter(
        (item) =>
          !(item.id === id && item.size === size && item.color === color),
      ),
    );
  };

  const updateQuantity = (
    id: string,
    size: Size,
    color: string,
    amount: number,
  ) => {
    updateCart((current) =>
      current
        .map((item) =>
          item.id === id && item.size === size && item.color === color
            ? { ...item, quantity: item.quantity + amount }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);

  // O item guarda o preço cheio do catálogo e o desconto é aplicado aqui, na
  // hora de somar. Assim um carrinho salvo antes da promoção também mostra o
  // valor certo, e encerrar a promoção não deixa preço velho para trás.
  const fullTotalInCents = cart.reduce(
    (total, item) => total + item.priceInCents * item.quantity,
    0,
  );

  const cartTotalInCents = cart.reduce(
    (total, item) => total + salePriceInCents(item.priceInCents) * item.quantity,
    0,
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        cartCount,
        cartTotalInCents,
        cartTotal: formatPrice(cartTotalInCents),
        cartSavingsInCents: fullTotalInCents - cartTotalInCents,
        isCartOpen,
        setIsCartOpen,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart deve ser usado dentro de um CartProvider");
  }
  return context;
}
