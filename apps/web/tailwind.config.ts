import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx,mdx}'],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: '1rem', xs: '1.25rem', sm: '1.5rem', lg: '2rem' },
      screens: { sm: '640px', md: '768px', lg: '1024px', xl: '1280px', '2xl': '1320px' },
    },
    extend: {
      screens: {
        xs: '480px',
      },
      colors: {
        royal: {
          50: '#f7f3fc',
          100: '#eee5f8',
          200: '#dbc8ef',
          300: '#c0a0e1',
          400: '#a173cf',
          500: '#844eb9',
          600: '#6b379d',
          700: '#562b7f',
          800: '#422066',
          900: '#2e1548',
          950: '#1c0c2e',
        },
        espresso: {
          50: '#fbf7f2',
          100: '#f4eadf',
          200: '#e8d4bf',
          300: '#d7b594',
          400: '#c29268',
          500: '#ad7549',
          600: '#935c3b',
          700: '#75462f',
          800: '#563426',
          900: '#3a231b',
          950: '#24140f',
        },
        gold: {
          50: '#fdf9ec',
          100: '#faf0cf',
          200: '#f4df9c',
          300: '#ecc763',
          400: '#e3ae35',
          500: '#d9a441',
          600: '#b77a1c',
          700: '#935b17',
          800: '#784819',
          900: '#633b19',
        },
        ink: '#171221',
        cream: '#fbf9f6',
        success: '#1f9d63',
        warning: '#d97706',
        danger: '#d43d51',
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        display: ['Fraunces', 'Georgia', 'Cambria', '"Times New Roman"', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(23,18,33,0.04), 0 8px 24px -12px rgba(46,21,72,0.18)',
        lift: '0 18px 50px -20px rgba(46,21,72,0.35)',
        glow: '0 0 0 1px rgba(132,78,185,0.25), 0 12px 40px -12px rgba(107,55,157,0.45)',
        card: '0 1px 0 rgba(23,18,33,0.04), 0 12px 32px -20px rgba(23,18,33,0.25)',
        'card-hover': '0 1px 0 rgba(23,18,33,0.04), 0 22px 44px -24px rgba(46,21,72,0.32)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      backgroundImage: {
        'hero-radial':
          'radial-gradient(1100px 520px at 85% -10%, rgba(132,78,185,0.20), transparent 60%), radial-gradient(800px 400px at -5% 20%, rgba(217,164,65,0.18), transparent 55%)',
        'royal-gradient': 'linear-gradient(135deg, #2e1548 0%, #562b7f 45%, #844eb9 100%)',
        'warm-gradient': 'linear-gradient(135deg, #3a231b 0%, #75462f 55%, #c29268 100%)',
        'seat-sheen': 'linear-gradient(145deg, rgba(255,255,255,0.35), rgba(255,255,255,0) 45%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(132,78,185,0.45)' },
          '70%': { boxShadow: '0 0 0 10px rgba(132,78,185,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(132,78,185,0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.22,1,0.36,1) both',
        float: 'float 6s ease-in-out infinite',
        shimmer: 'shimmer 1.8s linear infinite',
        'pulse-ring': 'pulse-ring 1.6s ease-out infinite',
      },
    },
  },
  plugins: [],
};

export default config;
