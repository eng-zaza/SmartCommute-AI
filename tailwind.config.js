/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        midnight: {
          950: '#050b14',
          900: '#08111f',
          850: '#0b1728',
          800: '#0f1f35',
          700: '#162b47',
        },
        electric: {
          400: '#5ea8ff',
          500: '#2f8cff',
          600: '#1473e6',
        },
        teal: { 300: '#6ee7d8', 400: '#2dd4bf', 500: '#14b8a6' },
        amber: { 400: '#fbbf24', 500: '#f59e0b' },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Noto Sans Arabic',
          'Arial',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 12px 40px -18px rgba(0, 20, 50, 0.35)',
        glow: '0 0 0 1px rgba(94,168,255,.18), 0 18px 60px -20px rgba(47,140,255,.55)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '.55' },
        },
      },
      animation: {
        'fade-up': 'fade-up .3s ease-out both',
        'pulse-soft': 'pulseSoft 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
