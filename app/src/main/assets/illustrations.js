'use strict'
const artCache = new Map()
function artwork(motif, c, g, wide) {
  const key = [motif, c, g, wide].join()
  if (artCache.has(key)) return artCache.get(key)
  const w = '#fff',
    p = (d, f = c, o = 1) => '<path d="' + d + '" fill="' + f + '" opacity="' + o + '"/>',
    l = (d, f = c, b = 1.4) =>
      '<path d="' +
      d +
      '" stroke="' +
      f +
      '" stroke-width="' +
      b +
      '" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    dot = (x, y, r, f = c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + f + '"/>',
    at = (x, y, r, s, a) =>
      '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')">' + a + '</g>',
    rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
  const spark = (x, y, r, f = g) =>
    at(x, y, 0, r / 10, p('M0 -10Q1 0 9 0Q1 1 0 10Q-1 1 -9 0Q-1 -1 0 -10', f))
  const bird = (x, y, s = 1) => at(x, y, -12, s, l('M-9 -3Q-2 -3 0 2Q2 -4 8 -4', c, 1.6))
  const leaf = (x, y, r, s, f) =>
    at(x, y, r, s, p('M0 0Q-16 -4 -25 -25Q-2 -25 0 0', f) + l('M-2 -2L-17 -16', w, 0.85))
  const flower = (x, y, r, s, f) =>
    at(
      x,
      y,
      r,
      s,
      rep(5, (i) => at(0, 0, i * 72, 1, p('M0 1C-15 -10 -9 -23 0 -19C8 -24 15 -10 0 1', f))) +
        dot(0, 0, 6, '#ffbc3d') +
        rep(7, (i) => at(0, 0, 51 * i, 1, dot(0, -4, 0.95, '#fff3be'))),
    )
  const pine = (x, y, s, f) =>
    at(x, y, 0, s, p('M-2 0V-10H-13L-6 -21H-11L-5 -31H-8L0 -48L8 -31H5L11 -21H6L13 -10H2V0Z', f))
  let emblem = '',
    scene = ''
  if (motif === 'bloom') {
    emblem =
      leaf(38, 50, -24, 0.95, '#5b975d') +
      leaf(53, 41, 74, 0.96, '#4e9172') +
      leaf(39, 54, 194, 0.72, '#92b45d') +
      leaf(35, 36, 36, 0.9, '#83ba80') +
      flower(31, 34, 0, 1.1, '#ffa2ac') +
      flower(53, 46, 28, 0.87, c) +
      flower(56, 17, -12, 0.5, '#ffce75') +
      spark(12, 56, 5)
    scene =
      l('M0 57Q65 77 155 43M205 45Q293 76 360 52', '#83ac87', 1.3) +
      rep(
        9,
        (i) =>
          leaf(
            12 + i * 15,
            60 - i * i * 0.16,
            i % 2 ? 10 : -69,
            0.45 + (i % 3) * 0.14,
            i % 2 ? '#92c885' : '#529176',
          ) +
          leaf(
            348 - i * 15,
            58 - i * i * 0.16,
            i % 2 ? 79 : 169,
            0.45 + (i % 3) * 0.14,
            i % 2 ? '#92c885' : '#529176',
          ),
      ) +
      at(12, 2, -8, 1, emblem) +
      at(292, -3, 12, 0.96, emblem) +
      flower(102, 50, 15, 0.53, c) +
      flower(257, 43, 45, 0.65, '#ffa1a9') +
      flower(130, 33, 36, 0.35, '#ffcb61') +
      at(142, -1, -4, 1.08, emblem) +
      spark(229, 28, 7) +
      spark(117, 61, 4, c)
  }
  if (motif === 'ink') {
    const hill =
      p('M-4 63L7 50L16 46L23 31L27 32L35 21L42 32L48 38L57 34L67 51L79 63Z', c, 0.25) +
      p('M0 65L12 54L20 52L30 42L33 44L41 34L51 50L60 49L82 66Z', c, 0.62) +
      p('M0 67Q12 59 23 60L41 53L50 57L62 56L82 67', c)
    emblem =
      dot(55, 22, 12, '#da7645') + hill + bird(16, 22, 0.62) + pine(18, 62, 0.46, c) + pine(22, 62, 0.34, c)
    scene =
      (wide === 'cover' ? '' : dot(224, 23, 18, '#df7549')) +
      rep(6, (i) =>
        at(-10 + 65 * i, [3, -22, -6, 18, -21, -4][i], 0, [1, 0.97, 0.94, 0.68, 1, 0.85][i], hill),
      ) +
      p('M0 54Q64 39 110 50T199 55Q295 31 360 51V77H0Z', '#e3efea') +
      p('M0 49Q32 28 92 60T201 64Q291 41 360 57V76H0Z', w) +
      p('M0 43Q38 39 119 68Q66 58 0 65ZM360 38Q336 60 260 67Q327 58 360 65Z', c) +
      rep(
        7,
        (i) =>
          pine(8 + i * 9, 48 + i * 2, [0.92, 0.54, 0.73, 0.32, 0.44, 0.21, 0.4][i], c) +
          pine(352 - i * 8, 47 + i * 2, [0.4, 0.79, 0.54, 0.68, 0.3, 0.42, 0.31][i], c),
      ) +
      l('M121 62H186M153 66H222M178 70H200M100 70H129', '#a6c6b8', 0.9) +
      p('M166 56Q181 62 198 54L191 61H173Z') +
      l('M182 55L179 46M177 49L190 57', c, 1.3) +
      dot(179, 45, 2) +
      bird(126, 12, 0.8) +
      bird(138, 19, 0.56) +
      bird(250, 29, 0.7)
  }
  if (motif === 'school') {
    const pencil = at(
      42,
      38,
      40,
      1,
      p('M-9 -26Q-9 -32 -5 -32H5Q9 -32 9 -26V19L0 34L-9 19Z', g) +
        p('M-9 -25H9V-19H-9ZM-9 17L0 34L9 17Z', '#ffe7bf') +
        p('M-4 27L0 34L4 27Z') +
        p('M-9 -25V-28Q-9 -33 -4 -33H4Q9 -33 9 -28V-25Z', '#fb7863') +
        l('M-4 -16V14', w, 2.5) +
        l('M5 -16V14', '#f18d23', 2),
    )
    const star = p('M0 -10L3 -3L11 -2L5 3L7 11L0 6L-7 11L-5 3L-11 -2L-3 -3Z', g)
    emblem =
      p('M6 48Q36 14 61 24L30 57L66 32L54 53', c, 0.13) +
      pencil +
      at(16, 21, -16, 0.8, star) +
      spark(65, 57, 7, c)
    scene =
      l('M8 54Q66 15 97 38C143 73 175 9 133 20C106 28 151 70 233 42S284 52 340 22', c, 1.6).replace(
        '<path',
        '<path stroke-dasharray="5 5"',
      ) +
      at(14, 0, -4, 1, emblem) +
      at(94, 16, 12, 0.72, star) +
      at(225, 48, -16, 1, star) +
      at(338, 58, -12, 0.76, star) +
      p('M257 22L337 7L295 55L287 35Z', c) +
      p('M287 35L332 10L289 44L279 57Z', '#8cb7ff') +
      p('M279 57L288 42L295 47Z', '#143578') +
      l('M137 65L187 59M149 68L181 65', g, 3) +
      spark(201, 24, 7, c)
  }
  if (motif === 'tide') {
    const boat =
      p('M37 6L36 46L8 46Z', g) +
      p('M41 12L42 46H65Z', c) +
      p('M6 49H71L61 60H18Z', c) +
      l('M22 54H52', w, 2) +
      p('M17 39L36 34V39L13 44Z', w)
    emblem = boat + bird(64, 16, 0.8) + l('M4 63Q13 58 22 64T40 64T58 64T76 64', '#39bcb4', 3)
    scene =
      (wide === 'cover' ? '' : dot(84, 35, 23, '#ffd58d')) +
      bird(121, 21) +
      bird(138, 12, 0.69) +
      bird(280, 27, 0.84) +
      (wide === 'cover' ? '' : at(168, 0, 0, 1, boat)) +
      at(53, 20, 0, 0.68, boat) +
      rep(3, (j) =>
        p(
          'M-18 ' + (48 + 9 * j) + 'q12 -10 24 0' + 't24 0'.repeat(16) + 'V78H-18Z',
          ['#aaece6', '#41bdbd', c][j],
        ),
      )
  }
  if (motif === 'lantern') {
    const lamp =
      l('M0 0V60M-3 52V66M3 52V66', g, 2) +
      p('M-12 7H12V50H-12Z', g) +
      dot(0, 28, 20, c) +
      l('M0 9V47M-4 9C-17 14 -17 42 -4 47M4 9C17 14 17 42 4 47', '#f38648', 1.5) +
      dot(0, 52, 3, c)
    const cloud = l('M0 0H48C63 0 61 -15 51 -15C39 -15 43 -5 49 -6M17 5H72M26 -6H39', g, 1.4)
    emblem = at(30, 2, 0, 1, lamp) + at(60, 3, 0, 0.67, lamp) + spark(60, 54, 7) + spark(9, 56, 4)
    scene =
      at(8, 3, 0, 1, emblem) +
      at(268, 2, 0, 1, emblem) +
      at(74, 55, 0, 1, cloud) +
      at(195, 32, 0, 1, cloud) +
      at(167, 6, 0, 0.84, lamp) +
      spark(126, 13, 7) +
      spark(237, 58, 8, c) +
      spark(88, 28, 5, c)
  }
  if (motif === 'space') {
    const planet =
      dot(40, 37, 24, c) +
      p('M21 22Q40 32 53 17Q42 10 32 14Z', '#8c7bf2') +
      l('M17 35C-18 70 81 40 75 23Q73 19 61 22', g, 5) +
      l('M43 54L55 49', '#aa9efc', 3)
    emblem = planet + spark(9, 17, 8) + spark(70, 54, 7, c) + dot(61, 9, 3, '#fe9065')
    scene =
      l('M0 51L45 34L96 53L122 20M243 53L286 22L316 47L347 28', '#a9a8f1') +
      at(140, 0, 0, 1, emblem) +
      rep(
        6,
        (i) =>
          spark([45, 96, 122, 243, 286, 316][i], [34, 53, 20, 53, 22, 47][i], 8, i % 2 ? c : g) +
          dot(25 + i * 61, i % 2 ? 11 : 65, 2, c),
      )
  }
  if (motif === 'orange') {
    const slice =
      dot(0, 0, 24, '#ff9829') +
      dot(0, 0, 21, '#fff4cf') +
      rep(8, (i) => at(0, 0, i * 45, 1, p('M0 -3L-6 -17Q0 -20 6 -17Z', g)))
    emblem =
      leaf(30, 30, 8, 0.82, '#68a152') +
      leaf(38, 27, 86, 0.98, '#308761') +
      dot(30, 42, 23, '#ff932c') +
      at(54, 48, 13, 0.88, slice) +
      l('M15 41Q16 34 22 32', w, 3) +
      spark(68, 19, 6)
    scene =
      rep(9, (i) => dot(10 + i * 43, 38, 2.6, g)) +
      at(143, -1, 0, 1, emblem) +
      at(6, 14, -8, 0.72, emblem) +
      at(304, 8, 9, 0.7, emblem) +
      at(101, 39, 17, 0.61, slice) +
      at(257, 37, -24, 0.56, slice) +
      spark(126, 18, 7, c) +
      spark(231, 52, 6) +
      leaf(264, 24, 84, 0.6, '#7bb754')
  }
  if (motif === 'winter') {
    const house =
      p('M18 33L40 12L60 34V63H18Z', g) +
      p('M48 25V9H55V32Z') +
      l('M11 38L40 10L68 38', c, 7) +
      l('M10 34L40 6L69 34', '#bfdced', 5) +
      p('M36 63V45H46V63M22 42H30V50H22Z', '#ffda85')
    emblem =
      house +
      pine(63, 69, 0.82, c) +
      pine(12, 68, 0.64, '#72a8a7') +
      spark(10, 14, 6, '#65b4dd') +
      dot(68, 9, 2, g)
    scene =
      p('M0 54Q78 20 180 52T360 36V75H0Z', '#dfedf8') +
      rep(21, (i) => dot(9 + i * 17, 5 + ((i * 83) % 39), 1.6, '#9cc7e4')) +
      at(133, 1, 0, 1, emblem) +
      at(190, 18, 0, 0.7, emblem) +
      rep(
        7,
        (i) =>
          pine(8 + i * 16, 64 - (i % 3) * 5, 0.44 + (i % 3) * 0.28, i % 2 ? c : '#7aada8') +
          pine(350 - i * 13, 70 - i, 0.6 + (i % 3) * 0.3, i % 2 ? '#569d9b' : c),
      ) +
      p('M0 63Q70 55 180 66T360 63V76H0Z', w)
  }

  const cover = wide === 'cover'
  const width = wide ? 360 : 80,
    height = cover ? 164 : 76
  if (cover) {
    const rect = (x, y, width, height, fill, rx = 0) =>
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${fill}"/>`
    const bg = (a, b) =>
      `<defs><linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="${a}"/><stop offset="100%" stop-color="${b}"/></linearGradient></defs>` +
      rect(0, 0, 360, 164, 'url(#sky)')
    const dots = rep(56, (i) => dot((i * 179) % 360, (i * 71) % 168, (i % 3) * 0.5 + 0.6, w))
    if (motif === 'school') {
      const grid = rep(24, (i) => l(`M${16 * i} 0v164M0 ${16 * i}h360`, '#779ef1', 0.55))
      const notebook =
        rect(0, 0, 142, 142, '#ffbc45', 10) +
        rect(6, 3, 130, 138, w, 7) +
        rep(
          9,
          (i) => rect(13 + i * 14, -4, 5, 14, c, 2) + l('M16 ' + (29 + i * 13) + 'h106', '#cadeee', 1.2),
        )
      scene =
        bg('#3565cc', '#629eff') +
        grid +
        at(42, 39, -10, 1, notebook) +
        at(113, 80, 0, 1.2, emblem) +
        at(-125, 8, 0, 1.4, scene) +
        at(
          222,
          144,
          -7,
          1,
          rect(0, 0, 150, 36, g, 5) + rep(15, (i) => l(`M${i * 10} 0v${i % 5 ? 7 : 14}`, '#ad602f')),
        ) +
        spark(299, 90, 9) +
        spark(19, 37, 6, w)
    }
    if (motif === 'ink')
      scene =
        bg('#b4d9cc', '#fff2d5') +
        dot(236, 48, 31, '#ef9859') +
        p('M0 70L75 26L114 69L179 42L272 89L335 36L360 55V165H0Z', c, 0.18) +
        p('M0 43Q100 125 144 88T360 59V165H0Z', c, 0.2) +
        at(0, 88, 0, 1, scene) +
        bird(146, 27) +
        bird(124, 37, 0.8)
    if (motif === 'bloom') {
      scene =
        bg('#fff0dd', '#ffb4b7') +
        dots +
        dot(180, 83, 64, '#fff7ea') +
        at(107, 10, 0, 1.89, emblem) +
        at(-35, 15, -18, 1.6, emblem) +
        at(318, 10, 34, 1.44, emblem) +
        at(0, 96, 0, 1, scene) +
        spark(112, 42, 9, c) +
        spark(260, 102, 10, c)
    }
    if (motif === 'orange') {
      scene =
        bg('#ffe098', '#ffb53e') +
        dots +
        rep(3, (i) => at(27 + i * 111, 11 + (i % 2) * 28, i * 7 - 10, 1.42, emblem)) +
        flower(139, 20, 0, 0.7, w) +
        flower(249, 122, 7, 0.95, w) +
        leaf(233, 16, 145, 1.3, '#549363') +
        leaf(67, 140, 183, 1.13, '#50a45c')
    }
    if (motif === 'space')
      scene =
        bg('#130f3c', '#4730a8') +
        dots +
        at(88, -3, 0, 2.25, emblem) +
        at(1, 34, -10, 0.82, emblem) +
        spark(292, 97, 11) +
        spark(70, 136, 9, w) +
        spark(297, 30, 5, w) +
        l('M33 109L95 78M268 55L335 20', '#97aaff', 1.2) +
        dot(94, 78, 3, w) +
        dot(335, 20, 3, w)
    if (motif === 'lantern')
      scene =
        bg('#ffe6b6', '#fff9eb') +
        dots +
        at(-52, -8, 0, 1.34, scene) +
        l('M0 125Q53 80 120 130T260 125T374 110', g, 3) +
        p('M0 98Q36 103 82 139T212 145T360 119V164H0Z', c) +
        at(195, -10, 0, 1.88, emblem) +
        spark(121, 83, 9) +
        spark(152, 90, 5, c)
    if (motif === 'tide')
      scene =
        bg('#64c3ed', '#e8fff4') +
        dot(75, 77, 39, '#ffdb9c') +
        p('M0 38H106Q88 14 71 27Q54 4 37 25Q12 23 0 38M249 49H360V17Q331 4 314 32Q267 24 249 49', w, 0.9) +
        at(0, 88, 0, 1, scene) +
        at(143, 12, 0, 1.98, emblem) +
        bird(142, 25) +
        bird(160, 13, 0.67)
    if (motif === 'winter')
      scene =
        bg('#163562', '#98c2df') +
        dots +
        dot(84, 43, 24, '#fff4c7') +
        at(-168, 15, 0, 2, scene) +
        rect(0, 160, 360, 4, w) +
        pine(32, 159, 1.8, c) +
        pine(321, 154, 2.3, c) +
        pine(291, 158, 1.41, '#659c98') +
        spark(152, 25, 7, w)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 3}" height="${height * 3}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${wide ? scene : emblem}</svg>`

  const uri = 'data:image/svg+xml;base64,' + btoa(svg)
  if (artCache.size >= 100) artCache.clear()
  artCache.set(key, uri)
  return uri
}
