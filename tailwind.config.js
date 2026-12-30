/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // AWS Cloudscape / Polaris semantic palette
        canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
        chrome: 'rgb(var(--bg-chrome) / <alpha-value>)',
        panel: 'rgb(var(--bg-panel) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated) / <alpha-value>)',
        active: 'rgb(var(--bg-active) / <alpha-value>)',
        inset: 'rgb(var(--bg-inset) / <alpha-value>)',
        line: 'rgb(var(--border-line) / <alpha-value>)',
        'line-strong': 'rgb(var(--border-strong) / <alpha-value>)',
        ink: 'rgb(var(--text-ink) / <alpha-value>)',
        'ink-secondary': 'rgb(var(--text-secondary) / <alpha-value>)',
        'ink-muted': 'rgb(var(--text-muted) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        'accent-hover': 'rgb(var(--accent-hover) / <alpha-value>)',
        'link-blue': 'rgb(var(--link-blue) / <alpha-value>)',
        'nav-dark': '#232f3e',
        'nav-darker': '#161e2d',

        // Legacy mapped tokens
        aws: {
          squid: '#232f3e',
          nav: 'rgb(var(--bg-panel) / <alpha-value>)',
          panel: 'rgb(var(--bg-panel) / <alpha-value>)',
          surface: 'rgb(var(--bg-elevated) / <alpha-value>)',
          hover: 'rgb(var(--bg-elevated) / <alpha-value>)',
          border: 'rgb(var(--border-line) / <alpha-value>)',
          borderLight: 'rgb(var(--border-strong) / <alpha-value>)',
          orange: 'rgb(var(--accent) / <alpha-value>)',
          orangeHover: 'rgb(var(--accent-hover) / <alpha-value>)',
          amber: '#d97706',
          blue: '#0972d3',
          cyan: '#0972d3',
          green: '#037f0c',
          red: '#d91515',
          text: 'rgb(var(--text-ink) / <alpha-value>)',
          muted: 'rgb(var(--text-secondary) / <alpha-value>)',
          dim: 'rgb(var(--text-muted) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', '"Open Sans"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
