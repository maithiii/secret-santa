import type { Config } from 'tailwindcss';
const config: Config = { content: ['./app/**/*.{js,ts,jsx,tsx,mdx}','./components/**/*.{js,ts,jsx,tsx,mdx}'], theme: { extend: { colors: { burgundy:'#873642', forest:'#183D32', cream:'#FBF6EC', champagne:'#EBD9B7', beige:'#F1E8D8', ink:'#244638', muted:'#685C4D' } } }, plugins: [] };
export default config;
