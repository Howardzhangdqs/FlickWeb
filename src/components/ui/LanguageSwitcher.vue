<template>
  <div class="lang-switcher" role="group" aria-label="Language">
    <MdiIcon :path="UI_ICONS.translate" :size="15" class="lang-icon" />
    <button
      v-for="item in options"
      :key="item.value"
      type="button"
      class="lang-btn"
      :class="{ active: preference === item.value }"
      :title="item.value === 'auto' ? autoTooltip : item.title"
      @click="setPreference(item.value)"
    >
      {{ item.value === 'auto' ? messages.meta.autoLabel : item.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { LOCALE_MESSAGES, useI18n, type LocalePreference } from '@/i18n'
import MdiIcon from './MdiIcon.vue'
import { UI_ICONS } from '@/utils/icons'

const { preference, detectedLocale, messages, setPreference } = useI18n()

const options: { value: LocalePreference; label: string; title: string }[] = [
  { value: 'auto', label: 'AUTO', title: 'Auto' },
  { value: 'zh-CN', label: '简', title: '简体中文' },
  { value: 'zh-TW', label: '繁', title: '繁體中文' },
  { value: 'en', label: 'EN', title: 'English' },
  { value: 'ja', label: '日', title: '日本語' },
]

const autoTooltip = computed(() =>
  messages.value.meta.autoTooltip(LOCALE_MESSAGES[detectedLocale.value].meta.languageName)
)
</script>

<style scoped>
.lang-switcher {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px 3px 3px 8px;
  background: rgba(4, 10, 24, 0.92);
  border: 1px solid rgba(59, 130, 246, 0.4);
  box-shadow: 0 0 16px rgba(37, 99, 235, 0.14);
}

.lang-icon {
  color: var(--blue-ice);
  margin-right: 4px;
}

.lang-btn {
  height: 28px;
  min-width: 34px;
  padding: 0 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
  white-space: nowrap;
}

.lang-btn:hover {
  background: rgba(59, 130, 246, 0.2);
  color: #ffffff;
}

.lang-btn.active {
  background: linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%);
  border-color: rgba(147, 197, 253, 0.7);
  color: #ffffff;
  box-shadow: 0 0 14px rgba(59, 130, 246, 0.52);
}
</style>
