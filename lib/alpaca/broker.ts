import { alpaca } from './client';
// The subset of Alpaca the pipeline uses. Tests pass a mock; production passes `alpaca`.
export type Broker = Pick<typeof alpaca, 'clock' | 'calendar' | 'account' | 'positions' | 'asset' | 'snapshots' | 'bars' | 'placeBracketBuy' | 'placeOcoSell' | 'orderByClientId' | 'orderById' | 'cancelOrder' | 'closePosition'>;
export const liveBroker: Broker = alpaca;
