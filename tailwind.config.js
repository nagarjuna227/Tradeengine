/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        tv: {
          bg: '#131722',
          surface: '#1e222d',
          card: '#2a2e39',
          border: '#363a45',
          hover: '#363c4e',
          text: '#d1d4dc',
          muted: '#787b86',
          green: '#089981',
          'green-light': '#26a69a',
          red: '#f23645',
          'red-light': '#ef5350',
          blue: '#2962ff',
          'blue-hover': '#1e53e5'
        }
      }
    },
  },
  plugins: [],
}
