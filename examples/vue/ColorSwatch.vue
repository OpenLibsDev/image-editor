<script setup>
import { ref, watchEffect } from "vue";
import ImageEditor from "@openlibsdev/image-editor";

const props = defineProps({ name: { type: String, default: "dark blue" }, lang: { type: String, default: "en" } });
const hex = ref(null);

// find the color by its name, in the given language
watchEffect(onCleanup => {
  let live = true;
  onCleanup(() => { live = false; });
  ImageEditor.findNamedColor(props.name, props.lang).then(c => {
    if (live) hex.value = c ? ImageEditor.toHex(c.hex || c.value || c.color) : null;
  });
});
</script>

<template>
  <p v-if="!hex">No color named “{{ name }}”</p>
  <div v-else style="display: flex; gap: 8px">
    <div class="swatch" :style="{ background: hex }">{{ hex }}</div>
    <div class="swatch" :style="{ background: ImageEditor.hexA(hex, 0.5) }">50%</div>
  </div>
</template>

<style scoped>
.swatch { width: 96px; height: 64px; border-radius: 8px; color: #fff; font: 12px monospace; display: grid; place-items: center; }
</style>
