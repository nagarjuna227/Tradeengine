import React, { useEffect, useRef } from 'react';
import { createChart, IChartApi, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import { Candle, IndicatorConfig } from '../types';
import {
  calculateRSI,
  calculateMACD,
  calculateATR,
  executeCustomScript,
} from '../utils/indicators';
import { X, Settings } from 'lucide-react';

interface SubIndicatorChartProps {
  candles: Candle[];
  indicator: IndicatorConfig;
  onRemove: (id: string) => void;
  onOpenSettings?: (id: string) => void;
}

export const SubIndicatorChart: React.FC<SubIndicatorChartProps> = ({
  candles,
  indicator,
  onRemove,
  onOpenSettings,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<any>(null);
  const extraSeriesRef = useRef<any[]>([]);

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      width: containerRef.current.clientWidth,
      height: containerRef.current.clientHeight,
      layout: {
        background: { color: '#131722' },
        textColor: '#787b86',
        fontSize: 10,
        fontFamily: 'Inter, sans-serif',
      },
      grid: {
        vertLines: { color: '#1e222d' },
        horzLines: { color: '#1e222d' },
      },
      timeScale: {
        visible: false, // hidden so it aligns with main chart
        borderColor: '#2a2e39',
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        scaleMargins: {
          top: 0.1,
          bottom: 0.1,
        },
      },
    });

    chartRef.current = chart;

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chartRef.current || candles.length === 0) return;

    const chart = chartRef.current;

    // Clear previous series
    if (seriesRef.current) {
      try {
        chart.removeSeries(seriesRef.current);
      } catch (e) {}
      seriesRef.current = null;
    }
    extraSeriesRef.current.forEach(s => {
      try {
        chart.removeSeries(s);
      } catch (e) {}
    });
    extraSeriesRef.current = [];

    if (indicator.type === 'RSI') {
      const period = Number(indicator.params.period) || 14;
      const rsiData = calculateRSI(candles, period);

      const rsiSeries = chart.addLineSeries({
        color: indicator.color || '#7e57c2',
        lineWidth: 2,
        priceLineVisible: false,
      });

      rsiSeries.setData(
        rsiData.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
      seriesRef.current = rsiSeries;

      // Add 70 and 30 guide lines
      rsiSeries.createPriceLine({
        price: 70,
        color: '#f23645',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: '70 OB',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: '#089981',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: '30 OS',
      });
    } else if (indicator.type === 'MACD') {
      const macdData = calculateMACD(
        candles,
        Number(indicator.params.fastPeriod) || 12,
        Number(indicator.params.slowPeriod) || 26,
        Number(indicator.params.signalPeriod) || 9
      );

      // Histogram
      const histSeries = chart.addHistogramSeries({
        priceScaleId: 'right',
      });
      histSeries.setData(
        macdData.histogram.map(h => ({
          time: h.time as UTCTimestamp,
          value: h.value,
          color: h.color,
        }))
      );

      // MACD line
      const macdLine = chart.addLineSeries({
        color: '#2962ff',
        lineWidth: 2,
        priceLineVisible: false,
      });
      macdLine.setData(
        macdData.macdLine.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );

      // Signal line
      const signalLine = chart.addLineSeries({
        color: '#ff9800',
        lineWidth: 1,
        priceLineVisible: false,
      });
      signalLine.setData(
        macdData.signalLine.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );

      seriesRef.current = macdLine;
      extraSeriesRef.current = [histSeries, signalLine];
    } else if (indicator.type === 'ATR') {
      const period = Number(indicator.params.period) || 14;
      const atrData = calculateATR(candles, period);

      const atrSeries = chart.addLineSeries({
        color: indicator.color || '#ff9800',
        lineWidth: 2,
        priceLineVisible: false,
      });
      atrSeries.setData(
        atrData.map(p => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
      seriesRef.current = atrSeries;
    } else if (indicator.type === 'Custom' && indicator.customScript) {
      const res = executeCustomScript(indicator.customScript, candles);
      if (res.success && res.data) {
        const customSeries = chart.addLineSeries({
          color: indicator.color || '#e040fb',
          lineWidth: 2,
          priceLineVisible: false,
        });
        customSeries.setData(
          res.data.map(p => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          }))
        );
        seriesRef.current = customSeries;
      }
    }
  }, [candles, indicator]);

  return (
    <div className="relative w-full h-36 bg-[#131722] border-t border-[#2a2e39] group">
      {/* Pane header with title & controls */}
      <div className="absolute top-1 left-2 z-10 flex items-center gap-2 bg-[#1e222d]/80 backdrop-blur px-2 py-0.5 rounded text-xs text-[#d1d4dc] border border-[#2a2e39]">
        <span className="font-semibold text-xs" style={{ color: indicator.color }}>
          {indicator.name}
        </span>
        <button
          onClick={() => onOpenSettings?.(indicator.id)}
          className="hover:text-white transition-colors"
          title="Settings"
        >
          <Settings className="w-3 h-3 text-[#787b86]" />
        </button>
        <button
          onClick={() => onRemove(indicator.id)}
          className="hover:text-red-400 transition-colors"
          title="Close pane"
        >
          <X className="w-3 h-3 text-[#787b86]" />
        </button>
      </div>

      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
};
