import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'SnapList — Smart Web List & Review Exporter',
    description:
      'Extract any web list, table, or review section into clean CSV, JSON, or clipboard tables in one click.',
    icons: {
      16: 'icon/16.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    permissions: ['activeTab', 'sidePanel', 'storage', 'scripting'],
    host_permissions: ['http://*/*', 'https://*/*'],
    action: {
      default_title: 'Open SnapList Exporter',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
