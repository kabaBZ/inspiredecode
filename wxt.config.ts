import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'InspireDecode',
    description: '从内容平台取证并产出可交给 agent 的复刻蓝图。',
    permissions: ['storage', 'sidePanel'],
    host_permissions: ['<all_urls>'],
    action: { default_title: 'InspireDecode' },
    content_scripts: [
      {
        // content-main.ts 不是 WXT 的扁平 content entrypoint；显式注册为 MAIN world 脚本。
        matches: ['https://www.xiaohongshu.com/*'],
        js: ['content-main.js'],
        run_at: 'document_start',
        world: 'MAIN',
      },
    ],
  },
});
