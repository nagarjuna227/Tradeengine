import React, { useEffect, useMemo, useRef } from 'react';
import { createChart, IChartApi, IPriceLine, ISeriesApi, SeriesMarker, UTCTimestamp } from 'lightweight-charts';
import { Candle, IndicatorConfig, REAExecutionPlan, TradeOrder, DetectedPattern } from '../types';
import {
  calculateEMA,
  calculateSMA,
  calculateBollingerBands,
  calculateSupertrend,
  calculateVWAP,
  executeCustomScript,
} from '../utils/indicators';
import { computeReaSignals, DEFAULT_REA_SIGNAL_OPTIONS, ReaSignal, ReaSignalOptions } from '../agents/reaSignals';

/** REA Signals runs on 5-minute bars only (the timeframe it was trained and backtested on). */
function isFiveMinute(candles: Candle[]): boolean {
  const recent = candles.slice(-50);
  if (recent.length < 3) return false;
  const gaps = recent.slice(1).map((c, i) => c.time - recent[i].time).sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] === 300; // median gap, so overnight gaps don't count
}

function reaOptions(ind: IndicatorConfig): ReaSignalOptions {
  const p = ind.params;
  const d = DEFAULT_REA_SIGNAL_OPTIONS;
  const num = (v: unknown, def: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : def);
  const str = (v: unknown, def: string) => (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v) ? v : def);
  return {
    model: p.model === 'learned' ? 'learned' : 'holdout',
    sides: p.sides === 'long' || p.sides === 'short' ? p.sides : 'both',
    rr: num(p.rr, d.rr),
    firstEntry: str(p.firstEntry, d.firstEntry),
    lastEntry: str(p.lastEntry, d.lastEntry),
    flatBy: str(p.flatBy, d.flatBy),
    maxPerDay: num(p.maxPerDay, d.maxPerDay),
  };
}

function reaMarkers(signals: ReaSignal[], showExits: boolean): SeriesMarker<UTCTimestamp>[] {
  const out: SeriesMarker<UTCTimestamp>[] = [];
  for (const s of signals) {
    const long = s.side > 0;
    const p = long ? s.pLong : s.pShort;
    out.push({
      time: s.time as UTCTimestamp,
      position: long ? 'belowBar' : 'aboveBar',
      color: long ? '#00c853' : '#ff1744',
      shape: long ? 'arrowUp' : 'arrowDown',
      size: 2,
      text: `${long ? 'LONG' : 'SHORT'} ${(p * 100).toFixed(0)}%${s.reason === 'open' ? ' (open)' : ''}`,
    });
    if (showExits && s.exitTime !== null && s.R !== null) {
      const tag = s.reason === 'target' ? 'TP' : s.reason === 'stop' ? 'SL' : 'Exit';
      out.push({
        time: s.exitTime as UTCTimestamp,
        position: long ? 'aboveBar' : 'belowBar',
        color: s.R >= 0 ? '#00c853' : '#ff1744',
        shape: 'circle',
        text: `${tag} ${s.R >= 0 ? '+' : ''}${s.R.toFixed(2)}R`,
      });
    }
  }
  return out;
}

interface TradingChartProps {
  candles: Candle[];
  activeCandle: Candle | null;
  liveBarOpen?: boolean; // the last candle is still forming (market open)
  indicators: IndicatorConfig[];
  activePlan: REAExecutionPlan | null;
  orders: TradeOrder[];
  patterns: DetectedPattern[];
  chartType: 'candles' | 'line' | 'area';
  onCrosshairMove?: (price: number | null, ohlc: Candle | null) => void;
  drawingsTool: string;
  planLines?: { price: number; color: string; title: string }[];
}

export const TradingChart: React.FC<TradingChartProps> = ({
  candles,
  activeCandle,
  liveBarOpen = false,
  indicators,
  activePlan,
  orders,
  patterns,
  chartType,
  onCrosshairMove,
  planLines,
}) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<any>(null);
  const volumeSeriesRef = useRef<any>(null);
  const indicatorSeriesMap = useRef<Map<string, ISeriesApi<'Line'>>>(new Map());
  const reaLinesRef = useRef<IPriceLine[]>([]);
  const planLinesRef = useRef<{ series: any; line: IPriceLine }[]>([]);

  // REA Signals on closed bars only (the forming bar is excluded so signals never repaint)
  const reaInd = indicators.find(ind => ind.type === 'REASignals' && ind.enabled);
  // while the market is open the last candle is still forming: leave it out so signals never repaint
  const activeTime = liveBarOpen ? activeCandle?.time : undefined;
  const reaSignals = useMemo(() => {
    if (!reaInd || !isFiveMinute(candles)) return [];
    const closed = activeTime === undefined ? candles : candles.filter(c => c.time < activeTime);
    return computeReaSignals(closed, reaOptions(reaInd));
  }, [candles, reaInd, activeTime]);

  // Initialize Chart
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: chartContainerRef.current.clientHeight,
      layout: {
        background: { color: '#131722' },
        textColor: '#787b86',
        fontSize: 12,
        fontFamily: 'Inter, sans-serif',
      },
      grid: {
        vertLines: { color: '#1e222d' },
        horzLines: { color: '#1e222d' },
      },
      crosshair: {
        mode: 1, // Magnet
        vertLine: {
          color: '#758696',
          width: 1,
          style: 3, // Dashed
          labelBackgroundColor: '#2a2e39',
        },
        horzLine: {
          color: '#758696',
          width: 1,
          style: 3,
          labelBackgroundColor: '#2a2e39',
        },
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        autoScale: true,
      },
    });

    chartRef.current = chart;

    // Create main price series
    let mainSeries: any;
    if (chartType === 'candles') {
      mainSeries = chart.addCandlestickSeries({
        upColor: '#089981',
        downColor: '#f23645',
        borderVisible: false,
        wickUpColor: '#089981',
        wickDownColor: '#f23645',
      });
    } else if (chartType === 'area') {
      mainSeries = chart.addAreaSeries({
        topColor: 'rgba(41, 98, 255, 0.4)',
        bottomColor: 'rgba(41, 98, 255, 0.0)',
        lineColor: '#2962ff',
        lineWidth: 2,
      });
    } else {
      mainSeries = chart.addLineSeries({
        color: '#2962ff',
        lineWidth: 2,
      });
    }
    mainSeriesRef.current = mainSeries;

    // Create volume series
    const volumeSeries = chart.addHistogramSeries({
      color: '#26a69a',
      priceFormat: {
        type: 'volume',
      },
      priceScaleId: '', // Separate scale
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.8,
        bottom: 0,
      },
    });
    volumeSeriesRef.current = volumeSeries;

    // Crosshair listener
    chart.subscribeCrosshairMove(param => {
      if (!param.time || !param.point) {
        onCrosshairMove?.(null, null);
        return;
      }
      const price = param.seriesData.get(mainSeries) as any;
      if (price) {
        const pVal = price.close !== undefined ? price.close : price.value;
        const ohlc = price.close !== undefined ? (price as Candle) : null;
        onCrosshairMove?.(pVal, ohlc);
      }
    });

    // Resize observer
    const handleResize = () => {
      if (chartContainerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: chartContainerRef.current.clientWidth,
          height: chartContainerRef.current.clientHeight,
        });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
      indicatorSeriesMap.current.clear();
      reaLinesRef.current = []; // they belonged to the removed series
    };
  }, [chartType]);

  // Update Data and Indicators
  useEffect(() => {
    if (!chartRef.current || !mainSeriesRef.current || !volumeSeriesRef.current || candles.length === 0) {
      return;
    }

    // Set Main Candlestick / Line data
    if (chartType === 'candles') {
      mainSeriesRef.current.setData(
        candles.map(c => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
    } else {
      mainSeriesRef.current.setData(
        candles.map(c => ({
          time: c.time as UTCTimestamp,
          value: c.close,
        }))
      );
    }

    // Set Volume data
    volumeSeriesRef.current.setData(
      candles.map(c => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(8, 153, 129, 0.4)' : 'rgba(242, 54, 69, 0.4)',
      }))
    );

    // Synchronize Overlay Indicators
    // REA Signals prints markers, not a line
    const mainIndicators = indicators.filter(ind => ind.enabled && ind.pane === 'main' && ind.type !== 'REASignals');
    const chart = chartRef.current;

    // Clean up removed indicators
    for (const [id, series] of indicatorSeriesMap.current.entries()) {
      if (!mainIndicators.find(ind => ind.id === id)) {
        chart.removeSeries(series);
        indicatorSeriesMap.current.delete(id);
      }
    }

    // Add or update active indicators
    mainIndicators.forEach(ind => {
      let series = indicatorSeriesMap.current.get(ind.id);
      if (!series) {
        series = chart.addLineSeries({
          color: ind.color,
          lineWidth: 2,
          priceLineVisible: false,
          crosshairMarkerVisible: true,
        });
        indicatorSeriesMap.current.set(ind.id, series);
      }

      // Compute indicator points
      let points: { time: UTCTimestamp; value: number }[] = [];

      if (ind.type === 'EMA') {
        const period = Number(ind.params.period) || 20;
        points = calculateEMA(candles, period).map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }));
      } else if (ind.type === 'SMA') {
        const period = Number(ind.params.period) || 20;
        points = calculateSMA(candles, period).map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }));
      } else if (ind.type === 'VWAP') {
        points = calculateVWAP(candles).map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }));
      } else if (ind.type === 'Supertrend') {
        const period = Number(ind.params.period) || 10;
        const mult = Number(ind.params.multiplier) || 3;
        const st = calculateSupertrend(candles, period, mult);
        points = st.trend.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }));
      } else if (ind.type === 'BollingerBands') {
        const bb = calculateBollingerBands(candles, 20, 2);
        // Middle band
        points = bb.middle.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }));
      } else if (ind.type === 'Custom' && ind.customScript) {
        const res = executeCustomScript(ind.customScript, candles);
        if (res.success && res.data) {
          points = res.data.map(p => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }));
        }
      }

      if (points.length > 0) {
        series.setData(points);
      }
    });

    // Update Chart Markers (Trades & Signals)
    updateMarkers();
  }, [candles, indicators, chartType, reaSignals]);

  // Real-time Tick update for active candle
  useEffect(() => {
    if (!activeCandle || !mainSeriesRef.current || !volumeSeriesRef.current) return;

    if (chartType === 'candles') {
      mainSeriesRef.current.update({
        time: activeCandle.time as UTCTimestamp,
        open: activeCandle.open,
        high: activeCandle.high,
        low: activeCandle.low,
        close: activeCandle.close,
      });
    } else {
      mainSeriesRef.current.update({
        time: activeCandle.time as UTCTimestamp,
        value: activeCandle.close,
      });
    }

    volumeSeriesRef.current.update({
      time: activeCandle.time as UTCTimestamp,
      value: activeCandle.volume,
      color: activeCandle.close >= activeCandle.open ? 'rgba(8, 153, 129, 0.4)' : 'rgba(242, 54, 69, 0.4)',
    });
  }, [activeCandle]);

  const updateMarkers = () => {
    if (!mainSeriesRef.current || candles.length === 0) return;

    const markers: SeriesMarker<UTCTimestamp>[] = [];

    // 1. Order markers
    orders.forEach(order => {
      const isLong = order.type === 'LONG';
      if (order.status === 'OPEN') {
        markers.push({
          time: order.timestamp as UTCTimestamp,
          position: isLong ? 'belowBar' : 'aboveBar',
          color: isLong ? '#089981' : '#f23645',
          shape: isLong ? 'arrowUp' : 'arrowDown',
          text: `${order.type} @ ${order.entryPrice}`,
        });
      } else if (order.status === 'CLOSED_WIN' && order.closeTimestamp) {
        markers.push({
          time: order.closeTimestamp as UTCTimestamp,
          position: isLong ? 'aboveBar' : 'belowBar',
          color: '#089981',
          shape: 'circle',
          text: `TP HIT +$${order.pnl.toFixed(1)}`,
        });
      } else if (order.status === 'CLOSED_LOSS' && order.closeTimestamp) {
        markers.push({
          time: order.closeTimestamp as UTCTimestamp,
          position: isLong ? 'belowBar' : 'aboveBar',
          color: '#f23645',
          shape: 'circle',
          text: `SL HIT -$${Math.abs(order.pnl).toFixed(1)}`,
        });
      }
    });

    // 2. Detected Pattern markers
    patterns.forEach(pattern => {
      markers.push({
        time: pattern.timestamp as UTCTimestamp,
        position: pattern.type === 'bullish' ? 'belowBar' : pattern.type === 'bearish' ? 'aboveBar' : 'aboveBar',
        color: pattern.type === 'bullish' ? '#26a69a' : pattern.type === 'bearish' ? '#ef5350' : '#ffa726',
        shape: pattern.type === 'bullish' ? 'arrowUp' : pattern.type === 'bearish' ? 'arrowDown' : 'circle',
        text: `REA: ${pattern.name}`,
      });
    });

    // 3. REA Signals: entry arrows, exit dots, and stop / target lines for an open trade
    if (reaInd) markers.push(...reaMarkers(reaSignals, reaInd.params.showExits !== false));
    for (const line of reaLinesRef.current) mainSeriesRef.current.removePriceLine(line);
    reaLinesRef.current = [];
    const open = reaSignals.find(s => s.reason === 'open');
    if (open) {
      const label = open.side > 0 ? 'REA LONG' : 'REA SHORT';
      reaLinesRef.current = [
        mainSeriesRef.current.createPriceLine({ price: open.stop, color: '#ff1744', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: `${label} SL` }),
        mainSeriesRef.current.createPriceLine({ price: open.target, color: '#00c853', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: `${label} TP` }),
      ];
    }

    // Sort markers chronologically (lightweight-charts requires sorted markers)
    markers.sort((a, b) => Number(a.time) - Number(b.time));
    mainSeriesRef.current.setMarkers(markers);
  };

  useEffect(() => {
    updateMarkers();
  }, [orders, patterns, reaSignals]);

  // Lines from outside the chart (a swing screener trade plan: entry / stop / target)
  useEffect(() => {
    for (const { series, line } of planLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        /* the series was replaced; its lines went with it */
      }
    }
    planLinesRef.current = [];
    const series = mainSeriesRef.current;
    if (!series || !planLines || candles.length === 0) return;
    planLinesRef.current = planLines
      .filter(l => Number.isFinite(l.price))
      .map(l => ({
        series,
        line: series.createPriceLine({ price: l.price, color: l.color, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: l.title }),
      }));
  }, [planLines, candles.length > 0, chartType]);

  return (
    <div className="relative w-full h-full flex flex-col bg-[#131722] overflow-hidden select-none">
      <div ref={chartContainerRef} className="w-full h-full" />
    </div>
  );
};
