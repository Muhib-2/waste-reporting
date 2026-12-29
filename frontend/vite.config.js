import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// A production build must point at a real API: with VITE_API_URL empty the app silently uses the built-in
// fake backend. Stop the build instead (VITE_ALLOW_FAKE=yes builds the demo on purpose).
function requireApiUrl() {
  return {
    name: 'require-api-url',
    config(_config, { command, mode }) {
      if (command !== 'build') return;
      const env = loadEnv(mode, process.cwd(), 'VITE_');
      const url = env.VITE_API_URL || '';
      if (!url && env.VITE_ALLOW_FAKE !== 'yes') throw new Error('VITE_API_URL is not set: refusing to build an app that would use the fake backend.');
      if (process.env.VERCEL && !/^https:\/\//.test(url)) throw new Error('On Vercel VITE_API_URL must be the https:// address of the deployed API.');
    },
  };
}

export default defineConfig({
  plugins: [requireApiUrl(), react(), tailwindcss()],
  server: { port: 5173 },
});
