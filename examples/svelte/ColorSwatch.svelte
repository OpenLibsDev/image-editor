<script>
  import ImageEditor from "@openlibsdev/image-editor";

  let { name = "dark blue", lang = "en" } = $props();
  let hex = $state(null);

  // find the color by its name, in the given language
  $effect(() => {
    let live = true;
    ImageEditor.findNamedColor(name, lang).then(c => {
      if (live) hex = c ? ImageEditor.toHex(c.hex || c.value || c.color) : null;
    });
    return () => { live = false; };
  });
</script>

{#if !hex}
  <p>No color named “{name}”</p>
{:else}
  <div style="display: flex; gap: 8px">
    <div class="swatch" style:background={hex}>{hex}</div>
    <div class="swatch" style:background={ImageEditor.hexA(hex, 0.5)}>50%</div>
  </div>
{/if}

<style>
  .swatch { width: 96px; height: 64px; border-radius: 8px; color: #fff; font: 12px monospace; display: grid; place-items: center; }
</style>
