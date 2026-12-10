import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#050C14',
          900: '#07131D',
          850: '#0A1926',
          800: '#0E2030',
          700: '#142B40',
          600: '#1D3A54',
        },
        cyan: {
          electric: '#13D9E8',
          glow: '#4BEAF5',
          muted: '#6AB8C4',
          dim: '#114A58',
        },
        lime: {
          signal: '#B7F45A',
          bright: '#CAFA7E',
          dim: '#223A1C',
        },
        severity: {
          critical: '#F04444',
          high: '#F59E0B',
          medium: '#EAB308',
          low: '#5BB8C9',
        },
        ink: {
          primary: '#EEF5F7',
          secondary: '#9FB3BC',
          muted: '#6E8590',
          subtle: '#4B616C',
        },
      },
      fontFamily: {
        display: ['Manrope', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        btn: '5px',
        card: '10px',
      },
      boxShadow: {
        'lime-glow': '0 10px 32px rgba(183, 244, 90, 0.20)',
        'cyan-glow': '0 0 36px rgba(19, 217, 232, 0.14)',
        'panel': '0 24px 64px rgba(2, 8, 14, 0.55)',
      },
      transitionDuration: {
        micro: '150ms',
        page: '220ms',
        reveal: '340ms',
      },
    },
  },
  plugins: [],
};

export default config;
