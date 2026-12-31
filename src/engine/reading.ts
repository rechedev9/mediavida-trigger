// El texto del juego se dibuja con un atlas de píxeles. Capturamos las frases
// originales, no una transcripción de la imagen ni una copia del guardado.
let lines: string[] | null = null;

export function readLine(text: string) {
  if (lines && text.trim() && !/^[+*!~^=>v-]$/.test(text)) lines.push(text.trim());
}

export function newLayer() {
  if (lines) lines.length = 0;
}

export function installReading(
  canvas: HTMLCanvasElement,
  motion: { get: () => boolean; set: (value: boolean) => void },
) {
  const live = document.createElement("div");
  live.className = "reader-status";
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");
  const button = document.createElement("button");
  button.className = "reader-open";
  button.textContent = "F2 · Lectura";
  button.setAttribute("aria-keyshortcuts", "F2");
  const dialog = document.createElement("dialog");
  dialog.className = "reader";
  dialog.setAttribute("aria-labelledby", "reader-title");
  const title = document.createElement("h2");
  title.id = "reader-title";
  title.textContent = "Lectura en pausa";
  const back = document.createElement("button");
  back.textContent = "Volver al juego (Esc)";
  const size = document.createElement("input");
  size.type = "range";
  size.min = "18";
  size.max = "48";
  size.step = "2";
  size.value = "26";
  const sizeLabel = document.createElement("label");
  sizeLabel.append("Letra ", size);
  const reduced = document.createElement("input");
  reduced.type = "checkbox";
  const motionLabel = document.createElement("label");
  motionLabel.append(reduced, " Movimiento reducido");
  const text = document.createElement("div");
  const controls = document.createElement("div");
  controls.className = "reader-controls";
  controls.append(back, sizeLabel, motionLabel);
  dialog.append(title, controls, text);
  document.body.append(button, live, dialog);
  const focusHint = document.createElement("div");
  focusHint.className = "focus-hint";
  focusHint.textContent = "En pausa · Haz clic para volver";
  focusHint.hidden = true;
  document.body.append(focusHint);
  window.addEventListener("blur", () => {
    focusHint.hidden = false;
  });
  window.addEventListener("focus", () => {
    focusHint.hidden = true;
  });
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "Mediavida Trigger. F2: pausar y ampliar texto. Mayús y Tab: salir del juego.",
  );
  canvas.setAttribute("aria-keyshortcuts", "F2");
  const width = button.offsetWidth;
  function resize() {
    const box = canvas.getBoundingClientRect();
    button.classList.toggle("compact", box.left < width + 12 && box.top < 46);
  }
  window.addEventListener("resize", resize);
  resize();
  function fontSize() {
    text.style.fontSize = `${size.value}px`;
    size.setAttribute("aria-valuetext", `${size.value} píxeles`);
  }
  size.addEventListener("input", fontSize);
  fontSize();
  reduced.addEventListener("change", () => motion.set(reduced.checked));
  lines = [];
  let latest = "";
  let timer = 0;
  function show() {
    reduced.checked = motion.get();
    text.textContent = latest || "Flechas: mover · Z: confirmar · X: volver · C: menú";
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  button.addEventListener("click", show);
  back.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => canvas.focus({ preventScroll: true }));
  // El diálogo nativo se ocupa de Esc, Tab y las flechas de los controles.
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.code === "F2" && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) {
          if (dialog.open) dialog.close();
          else show();
        }
      } else if (dialog.open || event.target === button) event.stopImmediatePropagation();
    },
    true,
  );
  return {
    get paused() {
      return dialog.open || !focusHint.hidden;
    },
    publish() {
      const current = lines?.join("\n") ?? "";
      if (current === latest) return;
      latest = current;
      window.clearTimeout(timer);
      // Esperar al texto completo evita anunciar la máquina de escribir letra a letra.
      timer = window.setTimeout(() => {
        live.textContent = latest;
      }, 180);
    },
  };
}
