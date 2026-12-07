import React, { useEffect, useRef } from 'react';
import { createChart, IChartApi, LineStyle, SeriesMarker, UTCTimestamp } from 'lightweight-charts';
import { ApiCandle, Trade } from '../../api/client';

// lightweight-charts renders timestamps as UTC; shift by +05:30 so the axis reads IST.
const IST = 19800;
const ist = (t: number) => (t + IST) as UTCTimestamp;

const base = (el: HTMLDivElement, height: number) =>
  createChart(el, {
    width: el.clientWidth,
    height,
    layout: { background: { color: '#131722' }, textColor: '#787b86', fontSize: 11 },
    grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
    rightPriceScale: { borderColor: '#2a2e39' },
    timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false },
    crosshair: { mode: 0 },
  });

function useChart(height: number, draw: (c: IChartApi) => void, deps: unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = base(ref.current, height);
    draw(chart);
    chart.timeScale().fitContent();
    const ro = new ResizeObserver(() => ref.current && chart.applyOptions({ width: ref.current.clientWidth }));
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

export const EquityChart: React.FC<{ points: { time: number; value: number }[]; unit: string }> = ({ points, unit }) => {
  const ref = useChart(
    220,
    chart => {
      const s = chart.addAreaSeries({
        lineColor: '#2962ff',
        topColor: 'rgba(41,98,255,0.35)',
        bottomColor: 'rgba(41,98,255,0.02)',
        lineWidth: 2,
        priceFormat: { type: 'custom', formatter: (v: number) => `${unit === '₹' ? '₹' : ''}${Math.round(v).toLocaleString('en-IN')}` },
      });
      // one point per timestamp (several trades can close on the same bar)
      const m = new Map<number, number>();
      points.forEach(p => m.set(p.time, p.value));
      s.setData([...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ time: ist(t), value: v })));
      s.createPriceLine({ price: 0, color: '#787b86', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
    },
    [points, unit]
  );
  return <div ref={ref} className="w-full" />;
};

export const TradeDayChart: React.FC<{ candles: ApiCandle[]; trades: Trade[] }> = ({ candles, trades }) => {
  const ref = useChart(
    300,
    chart => {
      const s = chart.addCandlestickSeries({
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
      });
      s.setData(candles.map(c => ({ time: ist(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
      const marks: SeriesMarker<UTCTimestamp>[] = [];
      for (const t of trades) {
        const long = t.side > 0;
        marks.push({
          time: ist(t.t_in),
          position: long ? 'belowBar' : 'aboveBar',
          color: long ? '#089981' : '#f23645',
          shape: long ? 'arrowUp' : 'arrowDown',
          text: `${long ? 'Long' : 'Short'} ${t.entry.toFixed(1)}${t.cp ? ` · ${t.strike}${t.cp}` : ''}`,
        });
        marks.push({
          time: ist(t.t_out),
          position: long ? 'aboveBar' : 'belowBar',
          color: t.R > 0 ? '#089981' : '#f23645',
          shape: 'circle',
          text: `${t.reason} ${t.R >= 0 ? '+' : ''}${t.R.toFixed(2)}R`,
        });
        s.createPriceLine({ price: t.stop, color: '#f23645', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'stop' });
        if (t.target !== null)
          s.createPriceLine({ price: t.target, color: '#089981', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'target' });
      }
      s.setMarkers(marks.sort((a, b) => (a.time as number) - (b.time as number)));
    },
    [candles, trades]
  );
  return <div ref={ref} className="w-full" />;
};
