export interface CashFlow {
    id: string;
    on: string;
    amount: number;
    confidence: number;
    kind: 'receivable' | 'payable' | 'transfer';
}
export function cashForecast(opening: number, flows: CashFlow[], from: string, through: string) {
    const included = flows.filter((flow) => flow.on >= from && flow.on <= through).sort((a, b) => a.on.localeCompare(b.on));
    let expected = opening;
    let weighted = opening;
    const points = included.map((flow) => { expected += flow.amount; weighted += flow.amount * flow.confidence; return { on: flow.on, expected, weighted: Math.round(weighted * 100) / 100 }; });
    return { opening, closing: expected, weightedClosing: Math.round(weighted * 100) / 100, points };
}
export function minimumLiquidity(forecast: ReturnType<typeof cashForecast>): number { return Math.min(forecast.opening, ...forecast.points.map((point) => point.weighted)); }
