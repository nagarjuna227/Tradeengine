# TradeEngine — TradingView-style Charting & REA Agent Platform

A modern, high-performance financial charting and quantitative analysis platform built with **TradingView Lightweight Charts**, **React**, **TypeScript**, and **Tailwind CSS**, featuring the **REA Agent (Reasoning, Execution, Analysis)**.

---

## 🌟 Key Features

### 1. 📈 Professional TradingView Charting
- **Official TradingView Engine**: Built on TradingView's canvas-accelerated `lightweight-charts`.
- **Chart Styles**: Toggle between Candlestick, Line, and Area charts.
- **Multiple Timeframes**: `1m`, `5m`, `15m`, `1h`, `4h`, `1D`.
- **Supported Assets**:
  - Crypto: `BTC/USDT`, `ETH/USDT`, `SOL/USDT`
  - Equities: `NVDA`, `AAPL`, `TSLA`
  - Forex: `EUR/USD`
- **Real-Time Market Tick Feeds**: Dynamic candle creation, sub-second tick oscillations, and volume histograms.
- **Drawing Tools**: Crosshair pointer, Trendlines, Horizontal S/R levels, Fibonacci retracement, Long/Short risk calculators, magnet mode, and ruler.

---

### 2. 🧮 Custom Indicator Engine & Script Studio
- **Pre-built Technical Indicators**:
  - **Trend**: EMA (20, 50, 200), SMA (20), Supertrend (10, 3), VWAP (Volume Weighted Average Price)
  - **Volatility**: Bollinger Bands (20, 2), Average True Range (ATR 14)
  - **Momentum & Oscillators**: RSI (14) with overbought/oversold bands, MACD (12, 26, 9) with histogram & signal line
- **Custom Script Studio (Pine/JS Language)**:
  - Write custom trading algorithms in JavaScript directly in the browser.
  - Access to real-time arrays: `closes`, `highs`, `lows`, `opens`, `volumes`, `times`.
  - Built-in functions: `sma(period)`, `ema(period)`, `rsi(period)`, `highest(arr, len)`, `lowest(arr, len)`, `crossover(a, b)`, `crossunder(a, b)`.
  - Compile, validate, and plot custom indicators onto the **Main Chart (Overlay)** or a **Separate Sub-Pane** with customizable colors.

---

### 3. 🤖 The REA Agent (Reasoning • Execution • Analysis)
An autonomous quantitative agent built into the platform:

#### 🧠 R — Reasoning Engine
- **Market Structure Evaluation**: Analyzes trend direction, EMA ribbon alignment, and market regime (Bullish / Bearish / Sideways).
- **Pattern Recognition**: Automatically scans and highlights candlestick formations (Bullish/Bearish Engulfing, Hammers, Shooting Stars, Dojis).
- **Multi-Indicator Consensus**: Calculates a consensus score from `-100` (Extreme Bearish) to `+100` (Extreme Bullish) across moving averages, oscillators, volatility bands, and volume.
- **Support & Resistance Clusters**: Detects dynamic pivot highs and lows.
- **Reasoning Narrative**: Explains step-by-step why the agent made a specific technical recommendation.

#### 🎯 E — Execution Engine
- **Trade Setup Generation**: Formulates structured `LONG` or `SHORT` trade plans with precise **Entry Price**, **Stop Loss (SL)**, and dual **Take Profit targets (TP1 & TP2)**.
- **Dynamic Risk Management**: Calculates risk-to-reward ratios (1:1.8 to 1:3.0) and recommended position sizing based on portfolio risk % (1% - 5%).
- **1-Click Execution**: Instantly launches paper trades into the simulated execution ledger.
- **Active Trade Tracking**: Real-time unrealized PnL ($ and %) tracking with automated SL/TP hit detection.

#### 📊 A — Analysis Engine
- **Performance Analytics**: Win rate (%), Net Realized P&L ($), Profit Factor, Max Drawdown (%), Sharpe Ratio, Expectancy, and Average Win/Loss.
- **Algorithmic Post-Mortem**: Continuous retrospective analysis on executed trades.
- **Trade Ledger & CSV Export**: Export complete trade history for offline analysis or journal tracking.
- **REA Copilot Chat**: Interactive conversational assistant to query market structure, risk levels, and indicator behavior.

---

### 4. 🎓 Learned weights (NIFTY 50, 5m)
On **NIFTY 50 at 5m** the REA Agent uses weights learned from real data instead of the hand-set scores. Every other symbol and timeframe still uses the hand-set rules.
- **What it predicts:** two logistic regressions over the agent's own indicator and pattern features. One gives the chance a LONG from the current close hits TP1 (1.8R) before its stop, the other the same for a SHORT. The trade is the one `execute()` plans, with costs.
- **When it signals:** BUY or SELL when either probability reaches the trained threshold, STRONG when it's 10 points above.
- **Files:** `training/features.py` is a line-for-line port of the TypeScript indicators and patterns. `training/train_rea.py` trains and walk-forward tests the model and writes `src/agents/reaModel.json`, which `src/agents/reaModel.ts` loads.
- **Retrain** after adding new 5-minute Nifty data (spot `spot_5m_*.json` files from FYERS):
  ```bash
  python training/train_rea.py "D:\Market Feed Day Trader Skill\india-day-trader-skill\research\nifty_5_strategies\data"
  npm run build
  ```
  The script prints the month-by-month out-of-sample results against the hand-set rules. Keep the new weights only if they still beat the rules.

---

### 5. 🧪 Backtester with Fyers data
A Python backend (`backend/`, FastAPI) keeps your Fyers keys and data on your machine. The **Backtest** and **Data** buttons in the toolbar use it.

```
React app (Vite :3000) ──/api──▶ FastAPI (:8000) ──▶ Fyers API v3 (login, history, option chain)
                                     │
                                     └─ SQLite backend/var/market.db (candles, expiry calendar, jobs)
```

- **Fyers login:** you sign in on Fyers' own page. The access token stays on the server in `backend/var/` and is never sent to the browser. Fyers tokens last one trading day, so you sign in again each day.
- **Data:** download index and continuous-futures bars (1m to daily) in the 100-day chunks Fyers allows, with rate limiting. You can also import existing JSON bar files, and refresh option expiries from the option chain.
- **Strategies:** REA Agent (learned or hand-set rules), ORB + volume, Gap fade, First red bar, and Custom script.
  - A custom script runs in your browser; only its +1/−1 signals go to the server.
  - Each strategy's parameters are a pydantic model, and the UI builds its form from that schema.
- **Instruments:**
  - **Index points:** R and points only.
  - **Futures:** lots, with futures charges.
  - **Options:** strike by ATM, ITM or OTM steps, or by target premium; expiry nearest, nearest including expiry day, or next. Premiums come from stored real option bars when available, otherwise Black-Scholes at your IV. Indian F&O charges and slippage are included.
- **Exits:** strategy default, stop plus flat time, stop plus R target, or ATR trail. Max trades per day and flat time are settable.
- **Results:** net, per trade, win %, average R, profit factor, max drawdown, first 70% vs last 30%, monthly P&L, equity curve, and a trade list. Click a trade to see its day on the chart with entry, exit, stop and target.
- **Real premiums:** "Fetch real premiums" downloads the option bars for trades still on model prices. Expired weekly contracts are often no longer served by Fyers, so fetch soon after expiry.
- **Correctness:** `backend/tests` checks fill rules, charges, symbols, the login flow (mocked Fyers) and the API. It also reproduces the research backtests exactly (ORB 181 trades ₹397, gap fade 59 trades ₹463, red bar 251 trades ₹525) on the same data.

#### Backend setup
1. Create an API app on https://myapi.fyers.in/dashboard and set its **Redirect URL** to `http://127.0.0.1:8000/api/auth/callback`.
2. Copy `backend/.env.example` to `backend/.env` and fill in `FYERS_APP_ID` and `FYERS_SECRET_KEY`. That file is git-ignored.
3. Install and run, from the project root:
   ```bash
   pip install -r backend/requirements.txt
   python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
   npm run dev
   ```
4. In the app, open **Data** and click **Sign in with Fyers**, then download history and refresh expiries.
5. Optional: import the Nifty research bars with `cd backend; python -m app.cli import <folder>`.
6. Tests: `cd backend; python -m pytest -q`.

---

### 6. 📡 Swing Screener (NSE daily charts)
Open it with **Screener** in the top toolbar. It runs strategy cards (readable JSON rules such as
`rsi(14) crosses above 40`) over the Nifty 500 on daily bars and shows:

- **Screener**: the market regime, the funnel layer by layer, today's trade plans (buy-stop entry,
  stop, quantity and ₹ risk sized from the card's capital and risk rules, PASS / REVIEW checks, NSE
  filings and headlines) and near misses. **Chart** opens the stock's daily chart with the entry and
  stop drawn on it.
- **Backtest**: rules alone vs rules + filters, in-sample vs out-of-sample, by regime and by year, in R
  after Indian charges, and a portfolio run against the Nifty 500.
- **Forward test**: the rules frozen on a date and paper-traded on every later bar.
- **Strategy**: the card in plain words.

Bundled cards (`backend/app/screener/strategies/`): `swing_rsi_pullback` (close > SMA 50 > SMA 200,
RSI 14 back above 40 on above-average volume) and `swing_rsi_breakout` (close > EMA 50 > EMA 200, RSI 14
crosses above 60 on 1.5× volume); both buy-stop above the signal high, stop at the 5-day low or 1 ATR,
exit on a close below the 20 EMA, and take new trades only when the market reads bullish.
Neither has a proven edge out of sample: read the Backtest tab before trading anything.

The engine is the MIT-licensed marketfeed screener (`backend/app/screener/marketfeed/`), run in the
background by the API (`/api/screener/...`). Its workspace (cached bars, scans, backtests, forward
tests) is `backend/var/screener`, or `SCREENER_HOME` in `backend/.env`. Data is free NSE lists and Yahoo
daily bars. It never places an order.

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+ or v20+)
- npm or pnpm

### Installation & Run

1. Clone or navigate to the project directory:
   ```bash
   cd c:\Users\Nagarjuna\OneDrive\Desktop\Tradeengine
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Launch development server:
   ```bash
   npm run dev
   ```

4. Open your browser:
   ```
   http://localhost:3000
   ```

5. Build for production:
   ```bash
   npm run build
   ```
