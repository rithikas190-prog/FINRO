/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#060a09',
        charcoal: '#0b1210',
        panel: '#0f1916',
        emerald: {
          450: '#10b981',
          950: '#022c22',
        },
        gold: {
          300: '#f5d782',
          400: '#eab308',
          500: '#d4af37',
          600: '#b38b22',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Space Grotesk', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
    },
  },
  plugins: [],
}
