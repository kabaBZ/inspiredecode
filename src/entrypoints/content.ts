import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: ['https://www.xiaohongshu.com/*'],
  main() {
    // 模块 A 在此注册页面生命周期：响应收集、悬浮按钮与拾取。
  },
});
