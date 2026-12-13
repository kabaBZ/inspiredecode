import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { registerRuntimeHandlers } from '@/runtime/router';

export default defineBackground(() => {
  browser.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error: unknown) => {
      console.error('[InspireDecode] Failed to configure side panel behavior', error);
    });

  registerRuntimeHandlers();
});
