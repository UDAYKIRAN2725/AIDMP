/** @type {import('tailwindcss').Config} */

/*
 * AIDMP theme: green and white only.
 *
 * The components use semantic colour names from the original (dark) design: zinc for neutral text, and rose / amber /
 * sky / violet / cyan / emerald for statuses. Instead of rewriting hundreds of class names, this file redefines those
 * names. In this theme:
 *
 *   zinc     text on light surfaces: 100 is the strongest text, 500 the muted text, 600 is decorative
 *   rose     "danger": the deepest forest green
 *   amber    "warning / testing": lime green
 *   sky      "in progress": leaf green
 *   violet   "review / paused": sea green
 *   cyan     "info / to do": mint
 *   emerald  "success": emerald
 *
 * Steps 200-400 are the dark, readable text shades (at least 4.5:1 on white); 500 is the base tone used for tinted
 * backgrounds and borders (usually with an opacity such as /10 or /30); 600 and up are solid fills.
 */

const scale = (s) => s;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        // Surfaces: white cards on a mint page
        surface: {
          0: '#f2f9f5',
          1: '#ffffff',
          2: '#eaf5ef',
          3: '#d9eee2',
        },
        line: {
          DEFAULT: '#d3e6da',
          strong: '#b4d2c0',
        },
        accent: {
          DEFAULT: '#12804a',
          hover: '#0e6c3d',
          muted: 'rgba(18,128,74,0.10)',
        },
        // The deep green sidebar
        forest: {
          DEFAULT: '#0e4632',
          deep: '#0a3425',
          soft: '#155a40',
          line: '#1d6b4f',
          text: '#cdebdc',
          muted: '#8fc2a9',
          bright: '#34d58b',
        },

        zinc: scale({
          50: '#f4faf6',
          100: '#14523b',
          200: '#1b5d43',
          300: '#2f6a52',
          400: '#43705a',
          500: '#4f7461',
          600: '#7e9f8d',
          700: '#a8c3b4',
          800: '#cfe2d7',
          900: '#e6f1ea',
          950: '#f4faf6',
        }),
        rose: scale({ 50: '#e8f5ee', 100: '#d3ecdf', 200: '#0b4a2f', 300: '#0f5a38', 400: '#14633f', 500: '#1a7a4d', 600: '#116b44', 700: '#0e5a39', 800: '#0b4a2f', 900: '#093b26', 950: '#06291a' }),
        amber: scale({ 50: '#f6f9e3', 100: '#ecf3c6', 200: '#4b5f0d', 300: '#556a0e', 400: '#637a0f', 500: '#8aa51f', 600: '#6d8714', 700: '#586e10', 800: '#46580d', 900: '#37460a', 950: '#252f07' }),
        sky: scale({ 50: '#e6f6ec', 100: '#cdeedb', 200: '#14693f', 300: '#14693f', 400: '#1a7f4b', 500: '#2fa564', 600: '#1a7f4b', 700: '#14693f', 800: '#105534', 900: '#0d442a', 950: '#082d1c' }),
        violet: scale({ 50: '#e4f5f1', 100: '#c8ebe3', 200: '#0d5f52', 300: '#0d5f52', 400: '#0e6d5f', 500: '#1f9d8a', 600: '#0e6d5f', 700: '#0d5f52', 800: '#0a4d42', 900: '#083d35', 950: '#05281f' }),
        cyan: scale({ 50: '#e9f8f1', 100: '#d2f0e3', 200: '#14654a', 300: '#14654a', 400: '#1c7a56', 500: '#3cb988', 600: '#1c7a56', 700: '#14654a', 800: '#10523c', 900: '#0d422f', 950: '#082b1f' }),
        emerald: scale({ 50: '#e5f6ec', 100: '#cdeedb', 200: '#0b5a33', 300: '#0d6b3c', 400: '#0f7a45', 500: '#17a05d', 600: '#12804a', 700: '#0d6b3c', 800: '#0b5a33', 900: '#094a2a', 950: '#06311c' }),
      },
      boxShadow: {
        card: '0 1px 2px rgba(18,80,52,0.06), 0 8px 20px -12px rgba(18,80,52,0.14)',
        pop: '0 16px 48px -16px rgba(14,70,50,0.38), 0 2px 8px rgba(14,70,50,0.08)',
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
    },
  },
  plugins: [],
};
