import React from 'react';
import {
  Crosshair,
  TrendingUp,
  Minus,
  Percent,
  MoveVertical,
  Compass,
  Magnet,
  Trash2,
  ZoomIn,
} from 'lucide-react';

interface DrawingToolbarProps {
  activeTool: string;
  onSelectTool: (tool: string) => void;
  onClearDrawings: () => void;
  isMagnetActive: boolean;
  onToggleMagnet: () => void;
  onResetZoom: () => void;
}

export const DrawingToolbar: React.FC<DrawingToolbarProps> = ({
  activeTool,
  onSelectTool,
  onClearDrawings,
  isMagnetActive,
  onToggleMagnet,
  onResetZoom,
}) => {
  const tools = [
    { id: 'cursor', name: 'Crosshair Pointer', icon: Crosshair },
    { id: 'trendline', name: 'Trend Line', icon: TrendingUp },
    { id: 'horizontal', name: 'Horizontal Level (S/R)', icon: Minus },
    { id: 'fib', name: 'Fibonacci Retracement', icon: Percent },
    { id: 'position', name: 'Long/Short Position Tool', icon: MoveVertical },
    { id: 'measure', name: 'Measure Distance & Range', icon: Compass },
  ];

  return (
    <div className="w-11 bg-[#1e222d] border-r border-[#2a2e39] flex flex-col items-center py-2 justify-between z-20 select-none">
      <div className="flex flex-col items-center gap-1 w-full px-1">
        {tools.map(t => {
          const Icon = t.icon;
          const isActive = activeTool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => onSelectTool(t.id)}
              title={t.name}
              className={`w-9 h-9 flex items-center justify-center rounded transition-colors group relative ${
                isActive
                  ? 'bg-[#2962ff] text-white'
                  : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
              }`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}

        <div className="w-6 h-[1px] bg-[#2a2e39] my-1" />

        {/* Magnet Mode */}
        <button
          onClick={onToggleMagnet}
          title={isMagnetActive ? 'Magnet: Enabled (Snaps to OHLC)' : 'Magnet: Disabled'}
          className={`w-9 h-9 flex items-center justify-center rounded transition-colors ${
            isMagnetActive ? 'bg-[#26a69a]/20 text-[#26a69a]' : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
          }`}
        >
          <Magnet className="w-4 h-4" />
        </button>

        {/* Fit / Reset Zoom */}
        <button
          onClick={onResetZoom}
          title="Reset Zoom & Scale"
          className="w-9 h-9 flex items-center justify-center rounded text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39] transition-colors"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
      </div>

      {/* Trash / Clear drawings */}
      <div className="w-full px-1">
        <button
          onClick={onClearDrawings}
          title="Clear all drawings and annotations"
          className="w-9 h-9 flex items-center justify-center rounded text-[#787b86] hover:text-red-400 hover:bg-[#2a2e39] transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
