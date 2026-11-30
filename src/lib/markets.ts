export const markets = ['kr', 'us', 'upbit', 'binance'] as const;
export type Market = (typeof markets)[number];
