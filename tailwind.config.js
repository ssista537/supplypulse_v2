/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Space Grotesk', 'sans-serif'],
        sans: ['Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      colors: {
        pulse: {
          50: '#EEEDFE', 100: '#CECBF6', 200: '#AFA9EC', 300: '#968FE5',
          400: '#7F77DD', 500: '#675ECB', 600: '#534AB7', 700: '#473F9E',
          800: '#3C3489', 900: '#26215C',
        },
        ink: {
          50: '#F7F7F5', 100: '#F1EFE8', 200: '#D3D1C7', 300: '#B4B2A9',
          400: '#888780', 500: '#5F5E5A', 600: '#444441', 700: '#33332F',
          800: '#252523', 900: '#1A1A18', 950: '#121211',
        },
      },
    },
  },
  plugins: [],
};
