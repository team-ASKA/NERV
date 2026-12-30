const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      // Every colour is a variable, in src/index.css: the light look and the dark one give them different values.
      // `white` is the ink and `black` what stands on it, so that "white at 10%" is a hairline in both.
      colors: {
        white: v('ink'),
        black: v('paper'),
        primary: v('ground'), // the page
        'input-bg': v('input'),
        // The main action, and nothing else.
        accent: { DEFAULT: v('signal'), hover: v('signal-hover'), on: v('on-signal') },
        surface: { DEFAULT: v('card'), raised: v('raised'), overlay: v('overlay') },
        // Second text, and small notes: at least 4.5:1 everywhere in both looks.
        calm: { DEFAULT: v('calm'), faint: v('faint') },
        border: { DEFAULT: 'rgb(var(--ink) / var(--line))', strong: 'rgb(var(--ink) / var(--line-strong))' },
        muted: { DEFAULT: v('calm') },
        // Status, always with a word beside it.
        success: { DEFAULT: v('success'), muted: 'rgb(var(--success) / 0.14)' },
        warning: { DEFAULT: v('warning'), muted: 'rgb(var(--warning-soft))' },
        danger: { DEFAULT: v('danger'), solid: '#DC2626', muted: 'rgb(var(--danger) / 0.14)' },
        info: { DEFAULT: v('info'), muted: 'rgb(var(--info) / 0.14)' },
      },
      fontFamily: {
        montserrat: ['"Montserrat Variable"', 'Montserrat', 'system-ui', 'sans-serif'],
        inter: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        cursive: ['"Caveat Variable"', 'Caveat', 'cursive'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 12px 32px -16px rgba(0,0,0,0.7)',
        glow: '0 0 0 1px rgba(255,255,255,0.22), 0 10px 40px -12px rgba(0,0,0,0.8)',
        focus: '0 0 0 3px rgba(255,255,255,0.45)',
      },
      transitionTimingFunction: {
        settle: 'cubic-bezier(0.22, 0.61, 0.21, 1)',
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pulse-ring': {
          '0%': { transform: 'scale(0.85)', opacity: '0.6' },
          '100%': { transform: 'scale(1.7)', opacity: '0' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.5s infinite',
        'fade-in': 'fade-in 0.3s ease-out both',
        'fade-in-up': 'fade-in-up 0.4s ease-out both',
        'pulse-ring': 'pulse-ring 1.6s ease-out infinite',
        'scale-in': 'scale-in 0.2s ease-out both',
      },
    },
  },
  plugins: [],
};
