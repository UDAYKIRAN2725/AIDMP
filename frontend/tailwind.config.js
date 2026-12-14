/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        // Neutral surface scale tuned for a dark UI
        surface: {
          0: '#0b0d12',
          1: '#11141b',
          2: '#171b24',
          3: '#1f2430',
        },
        line: {
          DEFAULT: '#232937',
          strong: '#2f3646',
        },
        accent: {
          DEFAULT: '#6e7bff',
          hover: '#8590ff',
          muted: 'rgba(110,123,255,0.14)',
        },
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
    },
  },
  plugins: [],
};
