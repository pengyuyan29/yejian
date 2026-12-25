'use strict'
const artCache = new Map()
const customArt = new Map()
function registerCustomArt(motif, spec) {
  if (!motif || !spec) return
  customArt.set(motif, spec)
  artCache.clear()
}
function svgToDataUri(svg) {
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)))
}
function artwork(motif, c, g, wide) {
  const key = [motif, c, g, wide].join()
  if (artCache.has(key)) return artCache.get(key)
  const custom = customArt.get(motif)
  if (custom) {
    const cover = wide === 'cover'
    if (custom.emblemFile && custom.sceneFile && custom.coverFile) {
      const file = cover ? custom.coverFile : wide ? custom.sceneFile : custom.emblemFile
      return 'art/' + file
    }
    const width = wide ? 360 : 80,
      height = cover ? 164 : 76
    const body = (cover ? custom.cover : wide ? custom.scene : custom.emblem)
      .replaceAll('{{c}}', c)
      .replaceAll('{{g}}', g)
    const uri = svgToDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 3}" height="${height * 3}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${body}</svg>`,
    )
    if (artCache.size >= 160) artCache.clear()
    artCache.set(key, uri)
    return uri
  }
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
    rect = (x, y, width, height, fill, rx = 0) =>
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${fill}"/>`,
    at = (x, y, r, s, a) =>
      '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')">' + a + '</g>',
    rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('')
  const spark = (x, y, r, f = g) =>
    at(x, y, 0, r / 10, p('M0 -10Q1 0 9 0Q1 1 0 10Q-1 1 -9 0Q-1 -1 0 -10', f))
  const star5 = (x, y, s = 1, f = g, rot = 0) =>
    at(
      x,
      y,
      rot,
      s,
      p('M0 -10L2.9 -3.2L10 -2.5L4.5 2.1L6.2 9.2L0 5.4L-6.2 9.2L-4.5 2.1L-10 -2.5L-2.9 -3.2Z', f),
    )
  const cloud = (x, y, s = 1, f = g) =>
    at(
      x,
      y,
      0,
      s,
      p('M0 6Q6 6 9 2Q12 -3 18 -3Q24 -3 26 2Q30 0 34 2Q38 4 36 8Q34 11 28 10H4Q-2 10 0 6Z', f, 0.92) +
        l('M6 10Q16 14 28 10M12 4Q17 -1 23 3', w, 1.1),
    )
  const huabiao = (x, y, s = 1) =>
    at(
      x,
      y,
      0,
      s,
      p('M-13 30H13V34H-13ZM-10 25H10V30H-10Z', '#e7d2a8') +
        l('M-11 27.5H11', g, 1) +
        p('M-4.5 -18H4.5V25H-4.5Z', '#f5e6c8') +
        p('M1.5 -18H4.5V25H1.5Z', '#dfc28d') +
        l('M-3.5 18Q4 13 -3.5 7Q4 1 -3.5 -5Q3 -10 -3 -14', g, 1.4) +
        p('M-16 -12Q-12 -18 -5 -13H5Q12 -18 16 -12Q13 -7 5 -9H-5Q-13 -7 -16 -12Z', g) +
        l('M-13 -12Q-9 -14 -6 -11M13 -12Q9 -14 6 -11', '#fff3cc', 0.9) +
        p('M-7.5 -20H7.5V-17H-7.5Z', g) +
        p('M-3.5 -20Q-4 -27 0 -29Q4 -27 3.5 -20Z', '#f3d48d') +
        dot(0, -29.5, 2.1, g),
    )
  const dove = (x, y, s = 1, f = w) =>
    at(
      x,
      y,
      0,
      s,
      p('M-12 2Q-4 -8 6 -6Q11 -5 14 -8Q11 -2 13 2Q7 5 0 6Q-6 7 -14 10Q-9 5 -12 2Z', f) +
        p('M-2 -4Q-8 -16 -16 -14Q-12 -6 -4 -2Z', f, 0.92) +
        p('M13 -7L17 -5.5L13 -4.5Z', g),
    )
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
  let partyFlag = ''
  if (motif === 'party') {
    partyFlag =
      l('M15 10V66', g, 2.4) +
      dot(15, 9, 3, g) +
      p('M16 13Q34 8 49 16Q62 22 72 15V43Q60 50 47 44Q33 37 16 42Z', c) +
      p('M16 37Q33 32 47 39Q60 45 72 38V43Q60 50 47 44Q33 37 16 42Z', '#9e1313') +
      star5(28, 25, 0.56, '#ffd84d') +
      star5(38, 19, 0.22, '#ffd84d', 15) +
      star5(41, 24, 0.22, '#ffd84d', 30) +
      star5(40, 30, 0.22, '#ffd84d', 10) +
      star5(36, 34, 0.22, '#ffd84d', -10)
    emblem =
      p('M4 60Q26 48 48 58T77 52V66Q52 72 30 64T4 68Z', g, 0.28) +
      huabiao(57, 36, 0.88) +
      at(-4, 0, 0, 0.92, partyFlag) +
      cloud(6, 56, 0.72, g) +
      spark(68, 14, 5.5, g)
    scene =
      p('M0 54Q90 30 180 54T360 44V64Q270 76 180 62T0 66Z', c, 0.16) +
      p('M0 60Q95 44 180 60T360 54V68Q270 74 180 66T0 70Z', c) +
      l('M0 58Q95 42 180 58T360 52', g, 2.2) +
      dot(180, 46, 26, '#fde6b0') +
      huabiao(52, 39, 0.92) +
      huabiao(308, 39, 0.92) +
      at(146, -2, 0, 0.95, partyFlag) +
      cloud(88, 50, 0.85, g) +
      cloud(236, 48, 0.85, g) +
      star5(118, 22, 0.55, g) +
      star5(244, 22, 0.55, g) +
      dove(106, 36, 0.7, w) +
      dove(254, 34, 0.7, w)
  }
  let natGate = null,
    natFirework = null
  if (motif === 'national') {
    natFirework = (x, y, s = 1, col = g) =>
      at(
        x,
        y,
        0,
        s,
        rep(8, (i) => at(0, 0, i * 45, 1, l('M0 -4V-13', col, 1.5) + dot(0, -15, 1.3, col))) +
          dot(0, 0, 2.5, c),
      )
    natGate = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        p('M-30 12H30V30H-30Z', c) +
          p('M-6 30V21Q0 16 6 21V30ZM-22 30V23Q-17 19 -12 23V30ZM12 30V23Q17 19 22 23V30Z', '#fff4d6') +
          p('M-34 12L-27 3H27L34 12Z', g) +
          p('M-24 3H24V12H-24Z', '#b11714') +
          p('M-28 3L-20 -7H20L28 3Z', g) +
          l('M-24 3H24M-30 12H30', '#ffe8a3', 1.2) +
          dot(-14, 10, 2.2, '#ffda59') +
          dot(0, 10, 2.5, '#ffda59') +
          dot(14, 10, 2.2, '#ffda59'),
      )
    emblem =
      natFirework(17, 19, 0.75, g) +
      natFirework(65, 17, 0.65, '#ff7d47') +
      natGate(40, 36, 0.96) +
      star5(40, 14, 0.58, g) +
      p('M6 66Q40 58 74 66L70 70Q40 64 10 70Z', g)
    scene =
      dot(180, 42, 30, '#ffe8b5') +
      natFirework(48, 22, 0.9, g) +
      natFirework(96, 17, 0.62, c) +
      natFirework(264, 17, 0.62, c) +
      natFirework(312, 22, 0.9, g) +
      huabiao(108, 41, 0.82) +
      huabiao(252, 41, 0.82) +
      natGate(180, 38, 1.15) +
      p('M0 64Q90 52 180 64T360 60V75H0Z', c) +
      l('M0 63Q90 51 180 63T360 59', g, 2) +
      dove(135, 22, 0.75, w) +
      dove(224, 24, 0.72, w)
  }
  let maRabbit = null,
    maOsmanthus = null
  if (motif === 'midautumn') {
    maRabbit = (x, y, s = 1, f = w) =>
      at(
        x,
        y,
        0,
        s,
        p('M-10 8Q-11 -4 -1 -6Q6 -7 9 0Q12 6 8 11H-9Q-12 11 -10 8Z', f) +
          p('M4 -4Q9 -11 14 -6Q16 -1 11 2Q6 3 4 -4Z', f) +
          p('M6 -9Q3 -20 8 -20Q11 -19 10 -8Z', f) +
          p('M10 -8Q11 -18 15 -16Q17 -14 13 -6Z', f) +
          dot(-11, 7, 3, f) +
          dot(11, -5, 1.1, c),
      )
    maOsmanthus = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        l('M0 16Q10 6 24 0', '#5a4a3a', 1.6) +
          dot(8, 9, 2.3, g) +
          dot(13, 5, 2.5, '#ffce54') +
          dot(18, 2, 2.2, g) +
          dot(22, -2, 2.4, '#ffce54') +
          dot(11, 12, 1.8, '#ffce54') +
          p('M16 4Q22 10 28 6Q23 2 16 4Z', '#4d7c63'),
      )
    emblem =
      dot(41, 35, 25, '#fce39c') +
      dot(41, 35, 21, g) +
      maRabbit(39, 41, 0.85, '#fffdf4') +
      cloud(6, 52, 0.75, c) +
      maOsmanthus(44, 16, 0.9) +
      spark(14, 18, 5, g)
    scene =
      p('M0 54Q80 42 180 54T360 48V75H0Z', c, 0.16) +
      dot(180, 36, 28, '#fde8a8') +
      dot(180, 36, 23, g) +
      maRabbit(177, 42, 0.9, '#fffdf4') +
      cloud(34, 42, 0.95, c) +
      cloud(108, 52, 0.82, '#5a7ca0') +
      cloud(214, 50, 0.85, '#5a7ca0') +
      cloud(286, 40, 0.95, c) +
      maOsmanthus(8, 24, 1.1) +
      at(352, 24, 0, -1, maOsmanthus(0, 0, 1.1)) +
      spark(132, 16, 6, g) +
      spark(228, 18, 6, g) +
      l('M146 66H214M160 70H200', g, 1.3)
  }
  let dbZongzi = null,
    dbBoat = null
  if (motif === 'dragonboat') {
    dbZongzi = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        p('M0 -24L22 14Q23 20 16 20H-16Q-23 20 -22 14Z', c) +
          p('M0 -24L8 20H-16Q-23 20 -22 14Z', '#2e8b6a') +
          l('M-16 6L16 6M-9 -6L9 -6M0 -24L0 20', '#9ee0c2', 1.1) +
          l('M-14 2L14 10M-14 10L14 2', g, 2.2) +
          dot(0, 6, 3.2, g),
      )
    dbBoat = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        p('M-46 6Q-20 15 44 8L54 -4Q42 2 28 2H-36Q-44 0 -52 -8Z', c) +
          p('M48 -3Q56 -12 62 -8Q58 -1 52 2Z', g) +
          p('M-48 -6Q-58 -14 -56 -2Q-52 4 -44 4Z', g) +
          l('M-34 6H36', g, 2) +
          rep(4, (i) => l(`M${-24 + i * 16} 7L${-30 + i * 16} 18`, '#16523d', 2)),
      )
    emblem =
      p('M10 56Q24 44 40 56T70 56V68H10Z', '#a8dfd0') +
      dbZongzi(40, 34, 0.96) +
      l('M16 42Q10 26 16 14M64 42Q70 26 64 14', '#4ea882', 1.8) +
      spark(64, 16, 5, g)
    scene =
      dot(68, 26, 16, '#ffe29c') +
      dbBoat(180, 42, 1.05) +
      dbZongzi(58, 38, 0.72) +
      dbZongzi(304, 38, 0.72) +
      rep(3, (j) =>
        p(
          'M-12 ' + (52 + j * 8) + 'q12 -7 24 0' + 't24 0'.repeat(16) + 'V78H-12Z',
          ['#bce8db', '#5fb89c', c][j],
        ),
      ) +
      spark(124, 16, 5.5, g) +
      spark(238, 18, 5.5, g)
  }
  let tdBook = null,
    tdBoard = null,
    tdBlossom = null
  if (motif === 'teacher') {
    tdBook = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        p('M-26 6Q-13 0 0 6Q13 0 26 6V22Q13 16 0 22Q-13 16 -26 22Z', '#f6efe2') +
          l('M-26 6Q-13 0 0 6Q13 0 26 6M0 6V22M-20 12Q-10 9 -4 12M4 12Q10 9 20 12', c, 1.5) +
          p('M-28 21Q-14 16 0 22Q14 16 28 21V25Q14 20 0 26Q-14 20 -28 25Z', c),
      )
    tdBoard = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        rect(-28, -22, 56, 36, g, 4) +
          rect(-24, -18, 48, 28, c, 2) +
          l('M-16 -9H14M-16 -2H6M-16 5H12', '#d7f0e6', 1.6) +
          rect(6, 7, 12, 3, '#ffdf9e', 1),
      )
    tdBlossom = (x, y, s = 1) =>
      at(
        x,
        y,
        0,
        s,
        rep(5, (i) => at(0, 0, i * 72, 1, dot(0, -6, 4.2, '#f7a1b0'))) + dot(0, 0, 3.2, g),
      )
    emblem =
      tdBoard(40, 31, 0.96) +
      tdBook(40, 44, 0.78) +
      tdBlossom(15, 16, 0.72) +
      tdBlossom(66, 48, 0.62) +
      spark(66, 15, 5, g)
    scene =
      l('M22 54Q98 20 180 50T338 30', g, 1.6).replace('<path', '<path stroke-dasharray="4 4"') +
      tdBoard(180, 35, 0.92) +
      tdBook(76, 38, 0.85) +
      tdBook(284, 38, 0.85) +
      tdBlossom(32, 24, 0.88) +
      tdBlossom(126, 22, 0.65) +
      tdBlossom(236, 24, 0.68) +
      tdBlossom(328, 26, 0.88) +
      spark(138, 52, 6, g) +
      spark(222, 50, 6, g)
  }
  let mdCarnation = null,
    mdHeart = null
  if (motif === 'mother') {
    mdCarnation = (x, y, s = 1, col = c) =>
      at(
        x,
        y,
        0,
        s,
        l('M0 0V28', '#528b67', 2.2) +
          p('M0 16Q-11 10 -14 16Q-7 20 0 18Z', '#528b67') +
          p('M0 12Q11 6 14 12Q7 16 0 14Z', '#6ba67e') +
          p('M-6 2Q0 7 6 2L4 -4H-4Z', '#528b67') +
          rep(7, (i) =>
            at(0, -8, -54 + i * 18, 1, p('M0 6C-5 -2 -4 -12 0 -14C4 -12 5 -2 0 6Z', i % 2 ? col : '#ea7b98')),
          ) +
          p('M-9 -6Q0 -15 9 -6Q0 -2 -9 -6Z', '#ffd3de', 0.5),
      )
    mdHeart = (x, y, s = 1, col = c) =>
      at(x, y, 0, s, p('M0 6C-12 -2 -12 -12 -5 -12C-1 -12 0 -8 0 -8C0 -8 1 -12 5 -12C12 -12 12 -2 0 6Z', col))
    emblem =
      dot(40, 38, 26, '#fff0f3') +
      at(30, 36, -16, 0.86, mdCarnation(0, 0, 1, '#e66c8e')) +
      at(50, 38, 16, 0.84, mdCarnation(0, 0, 1, c)) +
      mdCarnation(40, 32, 0.96, c) +
      p('M26 56Q40 50 54 56L50 63Q40 58 30 63Z', g) +
      mdHeart(16, 20, 0.65, '#f29cb3') +
      spark(64, 18, 5.5, g)
    scene =
      l('M16 54Q96 28 180 54T344 46', g, 1.8) +
      at(52, 34, -12, 0.92, mdCarnation(0, 0, 1, '#e66c8e')) +
      at(180, 32, 0, 1.05, mdCarnation(0, 0, 1, c)) +
      at(308, 34, 12, 0.92, mdCarnation(0, 0, 1, '#e66c8e')) +
      mdHeart(116, 30, 0.8, '#f5a5ba') +
      mdHeart(244, 30, 0.8, '#f5a5ba') +
      mdHeart(146, 48, 0.55, c) +
      mdHeart(214, 48, 0.55, c) +
      spark(86, 20, 6, g) +
      spark(274, 20, 6, g)
  }

  const cover = wide === 'cover'
  const width = wide ? 360 : 80,
    height = cover ? 164 : 76
  if (cover) {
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
    if (motif === 'party')
      scene =
        bg('#981111', '#d92b24') +
        dot(180, 94, 62, '#f5b93a') +
        dot(180, 94, 48, '#ffde82') +
        p('M0 116Q90 80 180 112T360 98V164H0Z', '#b81716') +
        l('M0 112Q90 76 180 108T360 94', '#ffd86b', 3.5) +
        huabiao(62, 92, 1.65) +
        huabiao(298, 92, 1.65) +
        at(126, 24, 0, 1.6, partyFlag) +
        cloud(14, 128, 1.25, '#ffd56e') +
        cloud(286, 126, 1.25, '#ffd56e') +
        star5(112, 34, 0.88, '#ffe27a') +
        star5(250, 34, 0.88, '#ffe27a') +
        dove(106, 68, 1.0, w) +
        dove(254, 62, 1.0, w)
    if (motif === 'national')
      scene =
        bg('#8c1010', '#d62822') +
        dots +
        dot(180, 82, 56, '#ffd97a') +
        natFirework(52, 36, 1.15, '#ffe27a') +
        natFirework(112, 24, 0.78, '#ff9c6e') +
        natFirework(248, 24, 0.78, '#ff9c6e') +
        natFirework(308, 36, 1.15, '#ffe27a') +
        huabiao(74, 96, 1.48) +
        huabiao(286, 96, 1.48) +
        natGate(180, 76, 1.88) +
        p('M0 132Q90 110 180 132T360 124V164H0Z', '#ad1412') +
        l('M0 130Q90 108 180 130T360 122', '#ffe07d', 3) +
        dove(126, 48, 0.92, w) +
        dove(234, 46, 0.92, w) +
        star5(180, 22, 0.88, '#ffe27a')
    if (motif === 'midautumn')
      scene =
        bg('#102342', '#2b5582') +
        dots +
        dot(180, 74, 52, '#fde8a8') +
        dot(180, 74, 43, g) +
        maRabbit(175, 86, 1.55, '#fffdf4') +
        p('M0 132Q90 118 180 132T360 126V164H0Z', '#17345a') +
        l('M124 144H236M146 151H214M164 157H196', '#e8b44c', 1.4) +
        cloud(32, 114, 1.2, '#4a6e94') +
        cloud(274, 112, 1.2, '#4a6e94') +
        cloud(98, 128, 0.95, '#6a8db3') +
        cloud(222, 126, 0.95, '#6a8db3') +
        maOsmanthus(10, 44, 1.65) +
        at(350, 44, 0, -1, maOsmanthus(0, 0, 1.65)) +
        spark(96, 36, 8, '#ffe79e') +
        spark(264, 38, 8, '#ffe79e')
    if (motif === 'dragonboat')
      scene =
        bg('#d8f3e8', '#7ac7ad') +
        dot(282, 42, 24, '#ffe29c') +
        p('M0 98Q78 44 166 86T360 66V164H0Z', c, 0.22) +
        p('M0 114Q104 72 204 106T360 88V164H0Z', c, 0.34) +
        dbBoat(180, 108, 1.52) +
        dbZongzi(58, 104, 1.05) +
        dbZongzi(304, 104, 1.05) +
        rep(3, (j) =>
          p(
            'M-12 ' + (126 + j * 13) + 'q14 -9 28 0' + 't28 0'.repeat(14) + 'V168H-12Z',
            ['#bce8db', '#5fb89c', c][j],
          ),
        ) +
        spark(114, 40, 7, g) +
        spark(228, 34, 6, g)
    if (motif === 'teacher')
      scene =
        bg('#1b453b', '#2e6e5e') +
        rep(20, (i) => l(`M${i * 20} 0V164`, '#ffffff', 0.2)) +
        l('M16 134Q100 94 180 128T344 114', g, 1.8).replace('<path', '<path stroke-dasharray="5 5"') +
        tdBoard(180, 62, 1.72) +
        tdBook(180, 114, 1.32) +
        tdBlossom(64, 48, 1.25) +
        tdBlossom(296, 46, 1.25) +
        tdBlossom(94, 126, 0.95) +
        tdBlossom(266, 126, 0.95) +
        spark(42, 92, 8, '#ffd97a') +
        spark(318, 92, 8, '#ffd97a')
    if (motif === 'mother')
      scene =
        bg('#fff0f4', '#f9cdd8') +
        dots +
        dot(180, 80, 62, '#fff9fb') +
        l('M16 134Q100 108 180 134T344 128', g, 2.2) +
        at(154, 76, -18, 1.4, mdCarnation(0, 0, 1, '#e66c8e')) +
        at(206, 78, 18, 1.38, mdCarnation(0, 0, 1, c)) +
        mdCarnation(180, 68, 1.62, c) +
        p('M152 114Q180 104 208 114L200 126Q180 118 160 126Z', g) +
        mdHeart(74, 58, 1.15, '#f29cb3') +
        mdHeart(286, 58, 1.15, '#f29cb3') +
        mdHeart(96, 112, 0.85, c) +
        mdHeart(264, 112, 0.85, c) +
        spark(54, 34, 8, g) +
        spark(306, 34, 8, g)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 3}" height="${height * 3}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>${wide ? scene : emblem}</svg>`

  const uri = svgToDataUri(svg)
  if (artCache.size >= 160) artCache.clear()
  artCache.set(key, uri)
  return uri
}
