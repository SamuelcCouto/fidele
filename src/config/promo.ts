/**
 * Desconto em TODAS as peças, em porcentagem. É a fonte única da promoção:
 * preço riscado, selos, gotas, faixa do topo, total do carrinho e o valor
 * cobrado no checkout saem daqui. Zero encerra a promoção no site inteiro,
 * sem caçar texto pelo código. Mude também no repositório de validação.
 *
 * Histórico: 23% de 2026-11-22 a 2026-11-27.
 *
 * O `: number` impede o TypeScript de fixar o tipo no valor atual: com 0, ele
 * viraria o tipo literal 0 e os testes que comparam com 23 nem compilariam.
 */
export const STORE_DISCOUNT_PERCENT: number = 0;
