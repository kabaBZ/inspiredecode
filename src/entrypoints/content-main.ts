// WXT 0.21 的 entrypoint finder 不识别 content-main.ts，因此该文件按 unlisted script 构建，
// 再由 wxt.config.ts 的 manifest 显式注册为 MAIN world、document_start 的内容脚本。
import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: ['https://www.xiaohongshu.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    // 模块 A 在此拦截页面网络响应，并通过 window.postMessage 转发。
  },
});
