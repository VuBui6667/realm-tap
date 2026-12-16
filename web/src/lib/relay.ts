/** The swap refuses reservations when the relay's newest block is older than this (MaxRelayLag in btcswap). */
const MAX_LAG_S = 3 * 3600

export const relayFresh = (time?: number) => time !== undefined && Date.now() / 1000 - time < MAX_LAG_S
