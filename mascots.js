// Mascotas de los jugadores. Las usan la página (dibujos) y el servidor (lista de ids).
// Debe haber al menos una por jugador: la sala admite 20.
(() => {
  const INK = "#17263a", PINK = "#f59aa8", WHITE = "#ffffff";
  const line = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
  // Con contorno (piezas grandes) y sin contorno (detalles).
  const O = (cx, cy, rx, ry, f, rot = 0) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}" ${line} transform="rotate(${rot} ${cx} ${cy})"/>`;
  const o = (cx, cy, rx, ry, f, rot = 0) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}" transform="rotate(${rot} ${cx} ${cy})"/>`;
  const P = (d, f) => `<path d="${d}" fill="${f}" ${line}/>`;
  const p = (d, f) => `<path d="${d}" fill="${f}"/>`;
  const L = (d) => `<path d="${d}" fill="none" ${line}/>`;
  const ears = (s) => `<g class="m-ears">${s}</g>`;
  const eyes = (y = 54, dx = 13, r = 4.4) => `<g class="m-eyes" style="transform-origin:50px ${y}px">${[50 - dx, 50 + dx].map((x) =>
    o(x, y, r, r * 1.15, INK) + o(x + r * 0.35, y - r * 0.45, r * 0.32, r * 0.32, WHITE)).join("")}</g>`;
  const smile = (y = 70) => L(`M43 ${y}q3.5 5 7 0q3.5 5 7 0`);
  const nose = (y, f = INK) => o(50, y, 4.6, 3.4, f);
  const cheeks = (y = 65, dx = 23) => o(50 - dx, y, 5, 3.4, PINK) + o(50 + dx, y, 5, 3.4, PINK);

  const list = [
    ["zorro", "Zorro", ears(P("M20 47L19 14L44 31Z", "#f08a3c") + P("M80 47L81 14L56 31Z", "#f08a3c")) +
      P("M15 48Q50 14 85 48Q78 74 50 89Q22 74 15 48Z", "#f08a3c") + p("M17 51Q38 52 50 87Q24 74 17 51Z", WHITE) + p("M83 51Q62 52 50 87Q76 74 83 51Z", WHITE) + eyes(53, 15) + nose(84)],
    ["gato", "Gato", ears(P("M20 48L21 15L46 32Z", "#93a4b8") + P("M80 48L79 15L54 32Z", "#93a4b8") + p("M26 38L26 24L37 32Z", PINK) + p("M74 38L74 24L63 32Z", PINK)) +
      O(50, 57, 35, 30, "#93a4b8") + L("M45 30v8M50 29v11M55 30v8") + L("M8 58l14 2M9 68l13-2M92 58l-14 2M91 68l-13-2") + eyes(55, 15) + nose(65, PINK) + smile(70)],
    ["perro", "Perro", O(50, 55, 32, 32, "#e2b07a") + p("M52 24Q80 26 81 54Q76 64 63 60Q50 52 52 24Z", "#b9793f") +
      ears(O(18, 52, 10, 23, "#8a5630", 12) + O(82, 52, 10, 23, "#8a5630", -12)) + o(50, 71, 16, 12, WHITE) + eyes(52, 13) + P("M45 76q5 15 10 0Z", PINK) + nose(66) + smile(73)],
    ["conejo", "Conejo", ears(O(35, 24, 9, 23, "#efe3d6", -8) + O(65, 24, 9, 23, "#efe3d6", 8) + o(35, 25, 4, 15, PINK, -8) + o(65, 25, 4, 15, PINK, 8)) +
      O(50, 62, 32, 28, "#efe3d6") + cheeks(70) + eyes(58, 14) + P("M46 75h8v8h-8Z", WHITE) + L("M50 75v8") + nose(68, PINK)],
    ["oso", "Oso", ears(O(23, 31, 12, 12, "#9b6a45") + O(77, 31, 12, 12, "#9b6a45") + o(23, 31, 6, 6, "#d9a982") + o(77, 31, 6, 6, "#d9a982")) +
      O(50, 56, 35, 32, "#9b6a45") + o(50, 69, 16, 12, "#e9c9a8") + eyes(52, 14) + nose(64) + smile(70)],
    ["panda", "Panda", ears(O(22, 30, 12, 12, INK) + O(78, 30, 12, 12, INK)) + O(50, 56, 35, 31, WHITE) + o(35, 54, 10, 12, INK, 25) + o(65, 54, 10, 12, INK, -25) +
      `<g class="m-eyes" style="transform-origin:50px 53px">${o(37, 53, 4.4, 5, WHITE) + o(63, 53, 4.4, 5, WHITE) + o(38, 54, 2.2, 2.6, INK) + o(62, 54, 2.2, 2.6, INK)}</g>` + nose(67) + smile(72)],
    ["rana", "Rana", O(29, 32, 14, 14, "#6cbf5a") + O(71, 32, 14, 14, "#6cbf5a") + O(50, 60, 38, 28, "#6cbf5a") + o(29, 32, 9, 9, WHITE) + o(71, 32, 9, 9, WHITE) + eyes(32, 21, 4.6) +
      L("M27 64Q50 84 73 64") + cheeks(62, 28) + o(46, 53, 1.6, 1.6, INK) + o(54, 53, 1.6, 1.6, INK)],
    ["pollito", "Pollito", ears(P("M50 25Q40 10 46 8Q50 12 50 16Q54 6 60 10Q58 18 50 25Z", "#f08a3c")) + O(50, 56, 34, 33, "#ffd84d") +
      P("M16 58Q6 66 14 74Q22 74 23 66Z", "#f5c22c") + P("M84 58Q94 66 86 74Q78 74 77 66Z", "#f5c22c") + eyes(52, 14) + cheeks(62, 22) + P("M41 62L50 57L59 62L50 71Z", "#f08a3c")],
    ["pinguino", "Pingüino", P("M17 58Q4 68 12 80Q21 78 22 70Z", "#2f4a68") + P("M83 58Q96 68 88 80Q79 78 78 70Z", "#2f4a68") + O(50, 54, 34, 38, "#2f4a68") +
      p("M50 38Q36 26 27 42Q22 62 32 78Q50 92 68 78Q78 62 73 42Q64 26 50 38Z", WHITE) + eyes(50, 13) + cheeks(61, 18) + P("M42 59L50 55L58 59L50 68Z", "#f08a3c")],
    ["cerdito", "Cerdito", ears(P("M20 42Q14 18 24 18Q38 22 42 32Z", "#f29cae") + P("M80 42Q86 18 76 18Q62 22 58 32Z", "#f29cae")) + O(50, 57, 35, 31, "#f8b6c3") +
      O(50, 67, 14, 10, "#f29cae") + o(45, 67, 2.4, 3.6, INK) + o(55, 67, 2.4, 3.6, INK) + eyes(50, 16)],
    ["koala", "Koala", ears(O(17, 41, 15, 16, "#9fb0bf") + O(83, 41, 15, 16, "#9fb0bf") + o(17, 42, 8, 9, "#e8eef4") + o(83, 42, 8, 9, "#e8eef4")) +
      O(50, 57, 32, 30, "#9fb0bf") + eyes(53, 16) + o(50, 63, 7, 10.5, INK) + L("M43 78q7 4 14 0")],
    ["leon", "León", ears(Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return O(+(50 + 32 * Math.cos(a)).toFixed(1), +(54 + 32 * Math.sin(a)).toFixed(1), 11, 11, "#c8692b"); }).join("")) +
      O(50, 55, 30, 29, "#f6bd60") + o(50, 67, 13, 9, "#fde6bf") + eyes(50, 12) + nose(62) + smile(67)],
    ["mono", "Mono", ears(O(15, 54, 11, 12, "#8a5630") + O(85, 54, 11, 12, "#8a5630") + o(15, 54, 6, 7, "#eec39a") + o(85, 54, 6, 7, "#eec39a")) + O(50, 54, 34, 34, "#8a5630") +
      p("M50 42Q36 28 27 44Q24 56 31 62Q26 80 50 83Q74 80 69 62Q76 56 73 44Q64 28 50 42Z", "#eec39a") + eyes(51, 12) + o(47, 63, 1.6, 1.6, INK) + o(53, 63, 1.6, 1.6, INK) + L("M37 70Q50 80 63 70")],
    ["buho", "Búho", ears(P("M20 40L18 12L42 26Z", "#7b5a3e") + P("M80 40L82 12L58 26Z", "#7b5a3e")) + O(50, 56, 34, 35, "#a57c55") + O(35, 48, 15, 15, WHITE) + O(65, 48, 15, 15, WHITE) + eyes(48, 14, 6.4) +
      P("M44 58L56 58L50 69Z", "#f5b32c") + L("M36 76q4 5 8 0M46 80q4 5 8 0M56 76q4 5 8 0")],
    ["raton", "Ratón", ears(O(21, 32, 18, 18, "#b7bec8") + O(79, 32, 18, 18, "#b7bec8") + o(21, 32, 11, 11, PINK) + o(79, 32, 11, 11, PINK)) + P("M20 54Q50 22 80 54Q78 78 50 88Q22 78 20 54Z", "#b7bec8") +
      L("M12 72l16-1M14 82l15-5M88 72l-16-1M86 82l-15-5") + eyes(56, 13) + nose(76, PINK) + L("M46 82q4 3 8 0")],
    ["vaca", "Vaca", P("M28 30Q18 24 22 12Q32 14 38 26Z", "#f3e2b8") + P("M72 30Q82 24 78 12Q68 14 62 26Z", "#f3e2b8") + ears(O(13, 44, 12, 7, WHITE, 20) + O(87, 44, 12, 7, WHITE, -20)) + O(50, 53, 30, 33, WHITE) +
      p("M55 21Q80 24 79 54Q66 62 58 48Q52 36 55 21Z", INK) + O(50, 74, 24, 14, "#f8b6c3") + o(41, 73, 2.6, 3.6, INK) + o(59, 73, 2.6, 3.6, INK) + L("M44 81q6 4 12 0") +
      `<g class="m-eyes" style="transform-origin:50px 50px">${o(37, 50, 4.4, 5, INK) + o(38.5, 48, 1.4, 1.4, WHITE) + o(64, 50, 5, 5.6, WHITE) + o(64, 51, 2.8, 3.2, INK)}</g>`],
    ["pulpo", "Pulpo", ears(P("M20 58Q6 74 14 84Q22 88 26 78Q28 90 36 90Q43 90 43 80Q45 92 50 92Q55 92 57 80Q57 90 64 90Q72 90 74 78Q78 88 86 84Q94 74 80 58Z", "#e8695a")) +
      P("M17 60Q12 16 50 14Q88 16 83 60Q84 78 50 78Q16 78 17 60Z", "#e8695a") + eyes(52, 14, 5.4) + cheeks(62, 25) + L("M42 63Q50 71 58 63") + o(34, 28, 5, 3.4, "#f59a8c", -25) + o(46, 22, 3, 2, "#f59a8c")],
    ["ajolote", "Ajolote", ears([[-1, 40, 34], [-1, 54, 4], [-1, 68, -26], [1, 40, -34], [1, 54, -4], [1, 68, 26]].map(([s, y, r]) => O(50 + s * 37, y, 13, 5.5, "#e8607c", r)).join("")) +
      O(50, 55, 33, 28, "#fbc6d0") + eyes(53, 19, 3.8) + cheeks(62, 24) + L("M36 62Q50 74 64 62")],
    ["abeja", "Abeja", ears(O(22, 32, 19, 12, "#dff1ff", 38) + O(78, 32, 19, 12, "#dff1ff", -38)) + L("M40 26Q36 12 28 12M60 26Q64 12 72 12") + o(28, 12, 4, 4, INK) + o(72, 12, 4, 4, INK) + O(50, 58, 31, 33, "#ffcf3f") +
      p("M22 70Q50 80 78 70L74 79Q50 88 26 79Z", INK) + p("M27 38Q50 28 73 38L69 32Q50 20 31 32Z", INK) + eyes(53, 13) + cheeks(62, 20) + L("M44 62q6 6 12 0")],
    ["ballena", "Ballena", ears(L("M50 27V18M50 18Q42 6 34 12M50 18Q58 6 66 12")) + P("M12 60Q12 28 50 28Q88 28 88 60Q86 88 50 88Q14 88 12 60Z", "#4a90d9") + p("M14 66Q50 58 86 66Q80 86 50 86.5Q20 86 14 66Z", "#e4f1fd") +
      L("M32 78q2 4 4 6M50 78v8M68 78q-2 4-4 6") + eyes(54, 25, 4.4) + cheeks(63, 32) + L("M40 66Q50 73 60 66")],
  ];

  globalThis.MASCOTS = list.map(([id, name, art]) => ({ id, name, art }));

  // Devuelve el dibujo. Con "live" se anima.
  globalThis.mascot = (id, className = "") => {
    const m = MASCOTS.find((x) => x.id === id);
    const box = document.createElement("span");
    box.className = `mascot ${className}`.trim();
    if (m) box.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${m.art}</svg>`;
    return box;
  };
})();
