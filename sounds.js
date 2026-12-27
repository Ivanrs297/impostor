// Sonidos del juego, generados en el momento: no hay archivos que descargar.
(() => {
  const KEY = "impostor:sonido";
  let on = true;
  try { on = localStorage.getItem(KEY) !== "no"; } catch { /* sin almacenamiento */ }
  let ctx = null;

  // Los navegadores solo permiten sonido después de tocar la pantalla.
  const unlock = () => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    ctx ??= new Audio();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  };
  for (const type of ["pointerup", "touchend", "keydown"]) document.addEventListener(type, unlock, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => { if (ctx && !document.hidden) unlock(); });

  function note(freq, at, length, volume) {
    const start = ctx.currentTime + at;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(ctx.destination);
    // Una nota y su octava suave: suena a marimba.
    for (const [ratio, type] of [[1, "triangle"], [2, "sine"]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * ratio;
      osc.connect(gain);
      osc.start(start);
      osc.stop(start + length);
    }
  }

  const tunes = {
    question: [[523.25, 0, 0.16], [783.99, 0.09, 0.3]],
    yourTurn: [[523.25, 0, 0.16], [659.25, 0.09, 0.16], [783.99, 0.18, 0.16], [1046.5, 0.27, 0.45]],
  };

  // Si el sonido aún no está permitido, se omite: tocarlo tarde confundiría.
  globalThis.playSound = (name) => {
    if (!on || ctx?.state !== "running") return false;
    for (const [freq, at, length] of tunes[name]) note(freq, at, length, 0.22);
    return true;
  };

  const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor"/>`;
  function paint(b) {
    b.innerHTML = `${ICON}<path d="${on ? "M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" : "M16 9.5l5 5M21 9.5l-5 5"}"/></svg>`;
    b.ariaLabel = on ? "Silenciar los sonidos" : "Activar los sonidos";
    b.title = b.ariaLabel;
  }
  globalThis.soundButton = (id) => {
    const b = document.createElement("button");
    b.id = id;
    b.type = "button";
    b.className = "sound";
    b.onclick = () => {
      on = !on;
      try { localStorage.setItem(KEY, on ? "si" : "no"); } catch { /* sin almacenamiento */ }
      document.querySelectorAll(".sound").forEach(paint);
      playSound("question");
    };
    paint(b);
    return b;
  };
})();
