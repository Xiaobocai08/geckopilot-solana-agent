import { useState } from 'react';
import type { OhlcvCandle } from '@shared/types';
import { formatTokenPrice, formatUsd } from '../lib/format';

interface OhlcvChartProps {
  candles: OhlcvCandle[];
  symbol: string;
}

export function OhlcvChart({ candles, symbol }: OhlcvChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!candles || candles.length < 2) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800/80 bg-[#080D16] text-xs font-mono text-slate-500">
        No live OHLCV candles available for {symbol}
      </div>
    );
  }

  const width = 760;
  const height = 248;
  const padLeft = 14;
  const padRight = 68;
  const padTop = 18;
  const priceHeight = 166;
  const volTop = padTop + priceHeight + 12;
  const volHeight = 40;
  const plotW = width - padLeft - padRight;

  const lows = candles.map((c) => c.low);
  const highs = candles.map((c) => c.high);
  const minP = Math.min(...lows);
  const maxP = Math.max(...highs);
  const rangeP = maxP - minP || maxP * 0.02 || 1;
  const maxVol = Math.max(...candles.map((c) => c.volume || 0), 1);

  const yForPrice = (p: number) => padTop + ((maxP - p) / rangeP) * priceHeight;
  const stepX = plotW / candles.length;
  const candleW = Math.max(3, Math.min(12, stepX * 0.62));

  const active = hoveredIdx !== null ? candles[hoveredIdx] : candles[candles.length - 1];
  const firstClose = candles[0].close;
  const lastClose = candles[candles.length - 1].close;
  const periodChangePct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxP - t * rangeP);

  return (
    <div className="rounded-xl border border-slate-800/80 bg-[#080D16] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-200">{symbol} / USD · 48H Hourly OHLCV</span>
          <span
            className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
              periodChangePct >= 0
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {periodChangePct >= 0 ? '+' : ''}
            {periodChangePct.toFixed(2)}% ({candles.length} candles)
          </span>
        </div>
        {active && (
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400">
            <span>
              O <strong className="text-slate-200">{formatTokenPrice(active.open)}</strong>
            </span>
            <span>
              H <strong className="text-emerald-300">{formatTokenPrice(active.high)}</strong>
            </span>
            <span>
              L <strong className="text-rose-300">{formatTokenPrice(active.low)}</strong>
            </span>
            <span>
              C <strong className="text-slate-100">{formatTokenPrice(active.close)}</strong>
            </span>
            {active.volume > 0 && (
              <span>
                V <strong className="text-slate-300">{formatUsd(active.volume, true)}</strong>
              </span>
            )}
            <span className="text-slate-500">
              {new Date(active.timestamp * 1000).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </span>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-60 w-full select-none"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {/* Horizontal Grid & Right Price Axis */}
        {gridTicks.map((price, idx) => {
          const y = yForPrice(price);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="rgba(148, 163, 184, 0.1)"
                strokeDasharray="3 4"
              />
              <text
                x={width - padRight + 8}
                y={y + 3.5}
                fill="#64748b"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatTokenPrice(price)}
              </text>
            </g>
          );
        })}

        {/* Candles + Volume Bars */}
        {candles.map((c, idx) => {
          const cx = padLeft + idx * stepX + stepX / 2;
          const isUp = c.close >= c.open;
          const color = isUp ? '#14F195' : '#F43F5E';
          const yHigh = yForPrice(c.high);
          const yLow = yForPrice(c.low);
          const yOpen = yForPrice(c.open);
          const yClose = yForPrice(c.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
          const volH = c.volume > 0 ? Math.max(2, (c.volume / maxVol) * volHeight) : 0;
          const isHovered = hoveredIdx === idx;

          return (
            <g
              key={c.timestamp}
              onMouseEnter={() => setHoveredIdx(idx)}
              className="cursor-crosshair"
            >
              {isHovered && (
                <line
                  x1={cx}
                  x2={cx}
                  y1={padTop}
                  y2={volTop + volHeight}
                  stroke="rgba(148, 163, 184, 0.35)"
                  strokeDasharray="2 3"
                />
              )}
              <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={color} strokeWidth="1.2" opacity={isHovered ? 1 : 0.85} />
              <rect
                x={cx - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyH}
                rx="1"
                fill={color}
                opacity={isHovered ? 1 : 0.85}
              />
              {volH > 0 && (
                <rect
                  x={cx - candleW / 2}
                  y={volTop + volHeight - volH}
                  width={candleW}
                  height={volH}
                  rx="1"
                  fill={color}
                  opacity={isHovered ? 0.55 : 0.22}
                />
              )}
              <rect
                x={padLeft + idx * stepX}
                y={padTop}
                width={stepX}
                height={height - padTop}
                fill="transparent"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
