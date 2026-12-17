/*
 * Jonli fon — WebGL shader
 * ------------------------------------------------------------
 * Rasm GPU'da har kadrda qayta chiziladi va hududlarga qarab jonlantiriladi:
 *   • osmondagi bulutlar sekin suzadi va daraxtlar ortidan o'tadi (daraxtlar qimirlamaydi)
 *   • shahar chiroqlari miltillaydi, ba'zilari vaqti-vaqti bilan o'chib yonadi
 *   • maysalar chayqaladi, piyoladan bug' ko'tariladi, quyosh nafas oladi
 *   • tungi osmonda vaqti-vaqti bilan uchar yulduz chaqnab o'tadi
 *   • osmonda Farg'onadan haqiqatan ko'rinadigan yulduz turkumlari (fon yulduzlaridan sal yorqinroq)
 *   • vodiydagi yo'llar bo'ylab mashinalar asta yurib o'tadi (oldida oq-sariq chiroq, ortida qizil)
 *
 * Barcha koordinatalar rasm ichida 0..1 oralig'ida (chap-yuqori = 0,0).
 * WebGL bo'lmasa yoki "harakatni kamaytirish" yoqilgan bo'lsa, oddiy rasm qoladi.
 */
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const host = document.getElementById('heroBg');
  const hero = document.getElementById('home');
  if (!host) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'hero-gl';
  canvas.setAttribute('aria-hidden', 'true');

  const opts = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  let gl = canvas.getContext('webgl2', opts);
  const isGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', opts);
  if (!gl) return;

  /* ---------------- Shaderlar ---------------- */
  const VERT = `
    attribute vec2 aPos;
    varying vec2 vUv;
    void main(){
      vUv = vec2(aPos.x * .5 + .5, .5 - aPos.y * .5);   // chap-yuqori = 0,0
      gl_Position = vec4(aPos, 0., 1.);
    }`;

  const FRAG = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uTex, uTree;   // uTex: asosiy rasm, uTree: daraxtlar (shaffof, chap 25%, osmon ustiga)
    uniform sampler2D uClouds, uSkyBase; // bulut qatlami (choksiz) va osmonning yorug'lik gradienti
    uniform vec2  uScale, uOffset, uTexel;
    uniform float uTime, uFract;
    uniform float uPan, uPx, uAspect;   // kamera ko'tarilishi, 1 piksel (rasm birligida), rasm nisbati
    uniform float uNight;               // 0 — quyosh botishi, 1 — tun (skrol bilan vaqt o'tadi)
    uniform vec2  uRes, uMouse;         // canvas o'lchami (px), sichqoncha (-1..1, fon siljishi yo'nalishida)
    uniform float uPanS;                // kamera ko'tarilishi, ekran balandligi birligida

    const float CLOUD_X0 = .205;        // bulut qatlami rasmning shu nuqtasidan boshlanadi (build_v2.py bilan bir xil)
    const float CLOUD_P  = 1.14485;     // bulut qatlamining davri (rasm kengligi birligida)
    const vec2  SUN      = vec2(.7304, .6232);   // quyosh markazi

    float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p){
      vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
    }
    float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= .5; } return v; }
    float lum(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    // yumshoq chetli to'rtburchak niqob: b = (x0, y0, x1, y1)
    float box(vec2 uv, vec4 b, float s){
      vec2 a = smoothstep(b.xy - s, b.xy, uv) * (1. - smoothstep(b.zw, b.zw + s, uv));
      return a.x * a.y;
    }
    // chetdan chiqsa oynadagidek aks ettiriladi (cho'zilgan chiziqlar o'rniga)
    vec2 mirror(vec2 uv){ return clamp(1. - abs(1. - abs(uv)), uTexel, 1. - uTexel); }
    vec3 tex(vec2 uv){ return texture2D(uTex, mirror(uv)).rgb; }

    // bitta yulduz qatlami: har katakda ehtimol bilan bitta, o'z ritmida miltillaydi
    vec3 starLayer(vec2 p, float dens, float thr, float size, float bright, float t){
      vec2 g = p * dens, c = floor(g), f = fract(g);
      float h = hash(c);
      if (h < thr) return vec3(0.);
      vec2  pos = vec2(hash(c + 1.7), hash(c + 3.1)) * .76 + .12;
      float d   = length(f - pos) / dens;                              // rasm birligida
      float r   = uPx * size * (.65 + .7 * hash(c + 5.3));
      float k   = (h - thr) / (1. - thr);                              // nodir = yorqinroq
      float tw  = .76 + .24 * sin(uTime * (.35 + 1.4 * hash(c + 7.7)) + h * 40.);   // yumshoq miltillash
      vec3  tint = mix(vec3(.72, .82, 1.), vec3(1., .9, .76), hash(c + 9.1));
      return tint * exp(-d * d / (r * r)) * bright * (.35 + .65 * k) * tw;
    }

    /* Chuqurlikdagi yulduzlar: 5 ta qatlam kamera tomon juda sekin yaqinlashadi.
       Uzoqdagisi mayda va xira, yaqinlashgani sari kattalashib, yorqinlashib chetga tarqaladi.
       Yaqin qatlamlar sichqoncha va skrolda ko'proq siljiydi (parallaks). */
    vec3 depthStars(vec2 p, float t){
      vec3 acc = vec3(0.);
      vec2 vp  = vec2(.0, -.12);                                        // yo'qolish nuqtasi (markazdan biroz yuqori)
      for (int i = 0; i < 5; i++) {
        float fi    = float(i);
        float z     = fract(fi / 5. + t / 200.);                        // 0 — uzoq, 1 — yaqin (juda sekin)
        float scale = mix(7., 1.7, z) * 16.;
        // yulduz ekranda +m siljishi uchun namuna koordinatasi -m siljiydi
        vec2  par   = -uMouse * (.004 + .035 * z * z) - vec2(0., uPanS * (.7 + .6 * z));
        vec2  q     = (p - vp + par) * scale + fi * 17.31;
        vec2  c     = floor(q), f = fract(q);
        float h     = hash(c + fi * 31.7);
        if (h < .982) continue;                                         // siyrak: har qatlamda ~150 yulduz
        vec2  pos   = vec2(hash(c + 1.7 + fi), hash(c + 3.1 + fi)) * .7 + .15;
        vec2  d     = (f - pos) / scale;                                // ekran balandligi birligida
        float rpx   = mix(.55, 2.3, z * z) * (.7 + .6 * hash(c + 5.3));
        float r     = rpx / uRes.y;
        float fade  = smoothstep(0., .35, z) * (1. - smoothstep(.82, 1., z));
        float tw    = .8 + .2 * sin(t * (.5 + 1.6 * h) + h * 50.);
        vec3  tint  = mix(vec3(.75, .84, 1.), vec3(1., .92, .8), hash(c + 9.1));
        acc += tint * exp(-dot(d, d) / (r * r)) * fade * tw * mix(.25, 1., z);
      }
      return acc;
    }

    /* Uchar yulduz: vaqt METEOR_SLOT soniyalik bo'laklarga bo'lingan, har bo'lakda ~55% ehtimol bilan bittasi
       (o'rtacha har ~12 s da bitta). Ekran koordinatasida chiziladi (p: ekran balandligi birligida, markaz = 0):
       ~1 soniya yashaydi, shuning uchun skrol paytida ham osmondan "uzilib" qolmaydi.
       Boshi yorqin oq-ko'kish, ortidagi izi iliq tusda ingichkalashib so'nadi. */
    /* Yulduz turkumlari: Farg'ona (40.39° N, 71.79° E), 15-sentabr, 21:00 — quyosh botgan tomonga (az ≈ 256°) qarab.
       Har bir yulduzning haqiqiy koordinatasi (RA/Dec, J2000) balandlik/azimutga o'tkazilib, osmon koordinatasiga
       (sp: rasm balandligi birligida) proyeksiya qilingan: ufq y = .635, 1 rasm balandligi = 45°.
       Pozitsiyalar tools/constellations.py skripti bilan hisoblangan (boshqa sana/vaqt uchun shu skriptni ishga tushiring). Yorqinlik va rang — yulduz kattaligi va B–V indeksidan.
       Turkumlar to'rtburchak chegarasi bilan tekshiriladi — boshqa piksellarda deyarli hech qanday hisob yo'q. */
    vec3 cstar(vec2 p, vec2 s, float b, float rpx, vec3 c, float t){
      vec2  d  = p - s;
      float dd = dot(d, d);
      float r  = rpx * 1.15 * uPx;
      if (dd > r * r * 30.) return vec3(0.);
      float tw = .86 + .14 * sin(t * (1.1 + fract(s.x * 13.7) * 1.6) + s.y * 57.);   // sokin miltillash
      return c * b * 1.2 * tw * (exp(-dd / (r * r)) + .14 * exp(-dd / (r * r * 9.)));   // yadro + yengil nur
    }
    vec3 constellations(vec2 p, float t){
      vec3 acc = vec3(0.);
      // <generated by tools/constellations.py — qo'lda tahrirlamang, skriptni qayta ishga tushiring>
      // Boötes: Arcturus, Izar, Muphrid, Seginus, Nekkar, delta Boo, rho Boo, zeta Boo
      if (p.x > 1.3395 && p.x < 1.8120 && p.y > -0.0784 && p.y < 0.5284) {
        acc += cstar(p, vec2(1.5517, 0.4026), 1.76, 2.60, vec3(1.00, 0.81, 0.61), t);   // Arcturus
        acc += cstar(p, vec2(1.5657, 0.1770), 1.23, 1.97, vec3(1.00, 0.88, 0.71), t);   // Izar
        acc += cstar(p, vec2(1.6167, 0.4984), 1.16, 1.89, vec3(1.00, 0.95, 0.87), t);   // Muphrid
        acc += cstar(p, vec2(1.7820, 0.0854), 1.08, 1.79, vec3(0.91, 0.93, 0.97), t);   // Seginus
        acc += cstar(p, vec2(1.7082, -0.0484), 0.98, 1.67, vec3(1.00, 0.88, 0.71), t);   // Nekkar
        acc += cstar(p, vec2(1.5510, -0.0217), 0.99, 1.68, vec3(1.00, 0.88, 0.72), t);   // delta Boo
        acc += cstar(p, vec2(1.6646, 0.1861), 0.96, 1.65, vec3(1.00, 0.79, 0.59), t);   // rho Boo
        acc += cstar(p, vec2(1.3695, 0.3738), 0.92, 1.59, vec3(0.84, 0.89, 0.99), t);   // zeta Boo
      }
      // Corona Borealis: Alphecca, beta CrB, theta CrB, gamma CrB, delta CrB, epsilon CrB
      if (p.x > 1.2681 && p.x < 1.4879 && p.y > -0.1490 && p.y < 0.0084) {
        acc += cstar(p, vec2(1.3778, -0.0216), 1.26, 2.01, vec3(0.81, 0.87, 1.00), t);   // Alphecca
        acc += cstar(p, vec2(1.4405, -0.0221), 0.94, 1.62, vec3(0.95, 0.95, 0.96), t);   // beta CrB
        acc += cstar(p, vec2(1.4579, -0.0693), 0.84, 1.50, vec3(0.76, 0.84, 1.00), t);   // theta CrB
        acc += cstar(p, vec2(1.3419, -0.0500), 0.91, 1.59, vec3(0.82, 0.88, 1.00), t);   // gamma CrB
        acc += cstar(p, vec2(1.3136, -0.0758), 0.80, 1.37, vec3(1.00, 0.92, 0.78), t);   // delta CrB
        acc += cstar(p, vec2(1.2981, -0.1190), 0.84, 1.50, vec3(1.00, 0.81, 0.61), t);   // epsilon CrB
      }
      // Hercules: zeta Her, eta Her, pi Her, epsilon Her, Kornephoros, Rasalgethi, delta Her, mu Her, theta Her, iota Her, tau Her, xi Her
      if (p.x > 0.7918 && p.x < 1.5826 && p.y > -0.7494 && p.y < -0.1605) {
        acc += cstar(p, vec2(1.2267, -0.3548), 1.13, 1.85, vec3(1.00, 0.94, 0.84), t);   // zeta Her
        acc += cstar(p, vec2(1.3485, -0.4278), 0.98, 1.67, vec3(1.00, 0.89, 0.73), t);   // eta Her
        acc += cstar(p, vec2(1.2124, -0.5436), 1.05, 1.76, vec3(1.00, 0.76, 0.56), t);   // pi Her
        acc += cstar(p, vec2(1.1537, -0.4279), 0.89, 1.56, vec3(0.81, 0.88, 1.00), t);   // epsilon Her
        acc += cstar(p, vec2(1.0946, -0.1905), 1.14, 1.86, vec3(1.00, 0.89, 0.72), t);   // Kornephoros
        acc += cstar(p, vec2(0.8218, -0.2778), 1.07, 1.78, vec3(1.00, 0.76, 0.56), t);   // Rasalgethi
        acc += cstar(p, vec2(1.0014, -0.4215), 1.06, 1.76, vec3(0.86, 0.90, 0.99), t);   // delta Her
        acc += cstar(p, vec2(0.9565, -0.5878), 1.00, 1.69, vec3(1.00, 0.93, 0.80), t);   // mu Her
        acc += cstar(p, vec2(1.1048, -0.7194), 0.90, 1.57, vec3(1.00, 0.78, 0.58), t);   // theta Her
        acc += cstar(p, vec2(1.3235, -0.6883), 0.91, 1.59, vec3(0.72, 0.82, 1.00), t);   // iota Her
        acc += cstar(p, vec2(1.5526, -0.3880), 0.89, 1.57, vec3(0.74, 0.83, 1.00), t);   // tau Her
        acc += cstar(p, vec2(0.9521, -0.6526), 0.94, 1.62, vec3(1.00, 0.89, 0.72), t);   // xi Her
      }
      // Lyra: Vega, epsilon Lyr, zeta Lyr, delta2 Lyr, Sulafat, Sheliak
      if (p.x > 0.8366 && p.x < 1.0669 && p.y > -0.9931 && p.y < -0.8700) {
        acc += cstar(p, vec2(1.0352, -0.9000), 1.74, 2.59, vec3(0.82, 0.88, 1.00), t);   // Vega
        acc += cstar(p, vec2(1.0369, -0.9351), 0.80, 1.36, vec3(0.90, 0.92, 0.97), t);   // epsilon Lyr
        acc += cstar(p, vec2(0.9942, -0.9265), 0.80, 1.44, vec3(0.91, 0.93, 0.97), t);   // zeta Lyr
        acc += cstar(p, vec2(0.9593, -0.9631), 0.80, 1.46, vec3(1.00, 0.69, 0.49), t);   // delta2 Lyr
        acc += cstar(p, vec2(0.8666, -0.9433), 1.04, 1.74, vec3(0.79, 0.86, 1.00), t);   // Sulafat
        acc += cstar(p, vec2(0.8991, -0.9142), 0.98, 1.66, vec3(0.82, 0.88, 1.00), t);   // Sheliak
      }
      // Cygnus: Deneb, Sadr, Gienah, delta Cyg, Albireo, eta Cyg, zeta Cyg
      if (p.x > 0.1978 && p.x < 1.2120 && p.y > -1.3802 && p.y < -0.9617) {
        acc += cstar(p, vec2(1.1820, -1.2387), 1.48, 2.27, vec3(0.86, 0.90, 0.99), t);   // Deneb
        acc += cstar(p, vec2(0.8897, -1.3502), 1.26, 2.01, vec3(1.00, 0.94, 0.83), t);   // Sadr
        acc += cstar(p, vec2(0.5648, -1.1960), 1.20, 1.94, vec3(1.00, 0.86, 0.69), t);   // Gienah
        acc += cstar(p, vec2(1.0589, -1.1686), 1.12, 1.84, vec3(0.80, 0.87, 1.00), t);   // delta Cyg
        acc += cstar(p, vec2(0.6994, -0.9917), 1.08, 1.79, vec3(1.00, 0.84, 0.65), t);   // Albireo
        acc += cstar(p, vec2(0.8095, -1.1904), 0.89, 1.57, vec3(1.00, 0.86, 0.69), t);   // eta Cyg
        acc += cstar(p, vec2(0.2278, -1.0543), 1.04, 1.75, vec3(1.00, 0.87, 0.70), t);   // zeta Cyg
      }
      // Aquila: Altair, Tarazed, Alshain, zeta Aql, delta Aql, theta Aql, lambda Aql
      if (p.x > -0.1772 && p.x < 0.4876 && p.y > -0.7056 && p.y < -0.2505) {
        acc += cstar(p, vec2(0.1754, -0.6437), 1.58, 2.40, vec3(0.92, 0.93, 0.97), t);   // Altair
        acc += cstar(p, vec2(0.2362, -0.6756), 1.15, 1.88, vec3(1.00, 0.73, 0.53), t);   // Tarazed
        acc += cstar(p, vec2(0.0968, -0.5949), 0.93, 1.61, vec3(1.00, 0.91, 0.76), t);   // Alshain
        acc += cstar(p, vec2(0.4576, -0.6583), 1.09, 1.80, vec3(0.82, 0.88, 1.00), t);   // zeta Aql
        acc += cstar(p, vec2(0.1500, -0.4834), 1.01, 1.71, vec3(0.96, 0.96, 0.95), t);   // delta Aql
        acc += cstar(p, vec2(-0.1472, -0.4464), 1.04, 1.74, vec3(0.78, 0.86, 1.00), t);   // theta Aql
        acc += cstar(p, vec2(0.0645, -0.2805), 0.99, 1.69, vec3(0.77, 0.85, 1.00), t);   // lambda Aql
      }
      // Ophiuchus: Rasalhague, Sabik, zeta Oph, Yed Prior, kappa Oph, Cebalrai, Yed Posterior, nu Oph
      if (p.x > 0.2108 && p.x < 0.8247 && p.y > -0.3601 && p.y < 0.2936) {
        acc += cstar(p, vec2(0.7216, -0.3301), 1.29, 2.05, vec3(0.89, 0.92, 0.98), t);   // Rasalhague
        acc += cstar(p, vec2(0.3295, 0.2375), 1.22, 1.95, vec3(0.85, 0.90, 0.99), t);   // Sabik
        acc += cstar(p, vec2(0.5381, 0.2636), 1.19, 1.92, vec3(0.83, 0.89, 1.00), t);   // zeta Oph
        acc += cstar(p, vec2(0.7359, 0.2399), 1.15, 1.87, vec3(1.00, 0.72, 0.52), t);   // Yed Prior
        acc += cstar(p, vec2(0.7947, -0.1345), 1.05, 1.75, vec3(1.00, 0.83, 0.64), t);   // kappa Oph
        acc += cstar(p, vec2(0.5500, -0.2304), 1.14, 1.87, vec3(1.00, 0.83, 0.64), t);   // Cebalrai
        acc += cstar(p, vec2(0.7046, 0.2399), 1.04, 1.74, vec3(1.00, 0.88, 0.71), t);   // Yed Posterior
        acc += cstar(p, vec2(0.2408, -0.0202), 1.02, 1.72, vec3(1.00, 0.87, 0.70), t);   // nu Oph
      }
      // Serpens: Unukalhai, beta Ser, delta Ser, epsilon Ser, gamma Ser, mu Ser
      if (p.x > 0.8028 && p.x < 1.1841 && p.y > -0.0006 && p.y < 0.3648) {
        acc += cstar(p, vec2(1.0146, 0.2108), 1.17, 1.90, vec3(1.00, 0.83, 0.63), t);   // Unukalhai
        acc += cstar(p, vec2(1.1541, 0.0761), 0.94, 1.62, vec3(0.85, 0.90, 0.99), t);   // beta Ser
        acc += cstar(p, vec2(1.1171, 0.1919), 0.91, 1.59, vec3(0.94, 0.94, 0.96), t);   // delta Ser
        acc += cstar(p, vec2(0.9582, 0.2118), 0.93, 1.61, vec3(0.89, 0.92, 0.98), t);   // epsilon Ser
        acc += cstar(p, vec2(1.1201, 0.0294), 0.90, 1.58, vec3(1.00, 0.97, 0.91), t);   // gamma Ser
        acc += cstar(p, vec2(0.8328, 0.3348), 0.97, 1.66, vec3(0.80, 0.87, 1.00), t);   // mu Ser
      }
      // Scorpius: Antares, Dschubba, Acrab, sigma Sco, tau Sco
      if (p.x > 0.2382 && p.x < 0.5389 && p.y > 0.4996 && p.y < 0.6229) {
        acc += cstar(p, vec2(0.3185, 0.5557), 1.52, 2.32, vec3(1.00, 0.66, 0.46), t);   // Antares
        acc += cstar(p, vec2(0.4833, 0.5929), 1.25, 1.99, vec3(0.76, 0.84, 1.00), t);   // Dschubba
        acc += cstar(p, vec2(0.5089, 0.5296), 1.17, 1.90, vec3(0.78, 0.86, 1.00), t);   // Acrab
        acc += cstar(p, vec2(0.3613, 0.5689), 1.11, 1.83, vec3(0.88, 0.91, 0.98), t);   // sigma Sco
        acc += cstar(p, vec2(0.2682, 0.5652), 1.13, 1.85, vec3(0.69, 0.80, 1.00), t);   // tau Sco
      }
      // Draco: Eltanin, Rastaban, xi Dra, nu Dra, delta Dra, zeta Dra, eta Dra, Edasich
      if (p.x > 1.3781 && p.x < 1.9704 && p.y > -0.7769 && p.y < -0.2454) {
        acc += cstar(p, vec2(1.4081, -0.7469), 1.26, 2.01, vec3(1.00, 0.73, 0.53), t);   // Eltanin
        acc += cstar(p, vec2(1.4854, -0.6557), 1.14, 1.86, vec3(1.00, 0.88, 0.71), t);   // Rastaban
        acc += cstar(p, vec2(1.5539, -0.7098), 0.93, 1.60, vec3(1.00, 0.82, 0.63), t);   // xi Dra
        acc += cstar(p, vec2(1.5510, -0.6542), 0.80, 1.35, vec3(0.94, 0.94, 0.96), t);   // nu Dra
        acc += cstar(p, vec2(1.8574, -0.7195), 1.07, 1.78, vec3(1.00, 0.87, 0.70), t);   // delta Dra
        acc += cstar(p, vec2(1.8733, -0.5356), 1.05, 1.76, vec3(0.76, 0.84, 1.00), t);   // zeta Dra
        acc += cstar(p, vec2(1.8495, -0.4426), 1.15, 1.87, vec3(1.00, 0.89, 0.74), t);   // eta Dra
        acc += cstar(p, vec2(1.9404, -0.2754), 1.03, 1.73, vec3(1.00, 0.83, 0.64), t);   // Edasich
      }
      // </generated>
      return acc;
    }

    const float METEOR_SLOT = 6.5;
    vec3 meteor(vec2 p, float t){
      float slot = floor(t / METEOR_SLOT);
      if (hash(vec2(slot, 4.21)) < .45) return vec3(0.);
      float dur   = mix(.7, 1.15, hash(vec2(slot, 7.7)));
      float t0    = hash(vec2(slot, 1.3)) * (METEOR_SLOT - dur - .2);
      float k     = (t - slot * METEOR_SLOT - t0) / dur;            // 0..1 — hayot davri
      if (k < 0. || k > 1.) return vec3(0.);
      float asp   = uRes.x / uRes.y;
      vec2  S     = vec2((hash(vec2(slot, 2.9)) - .5) * asp * .85, mix(-.45, .05, hash(vec2(slot, 5.5))));
      float side  = hash(vec2(slot, 8.8)) < .5 ? -1. : 1.;
      float a     = mix(.55, 1.15, hash(vec2(slot, 3.3)));          // vertikaldan og'ish burchagi (rad)
      vec2  dir   = vec2(side * sin(a), cos(a));                    // pastga, chapga yoki o'ngga qiya
      float dist  = mix(.28, .5, hash(vec2(slot, 6.1)));            // umumiy uchish masofasi
      float trail = mix(.09, .18, hash(vec2(slot, 9.4))) * min(1., k * 4.);   // iz avval o'sadi
      vec2  q     = p - (S + dir * dist * k);                       // boshiga nisbatan
      if (dot(q, q) > (trail + .02) * (trail + .02)) return vec3(0.);
      float px    = 1. / uRes.y;
      float along = dot(q, -dir), perp = dot(q, vec2(-dir.y, dir.x));
      float tail  = 0.;
      if (along > 0. && along < trail) {
        float u  = along / trail;
        float wd = px * mix(1.4, .5, u);                            // boshida qalinroq, oxirida ingichka
        tail = exp(-perp * perp / (wd * wd)) * pow(1. - u, 1.6);
      }
      float head  = exp(-dot(q, q) / (px * px * 5.));
      float env   = smoothstep(0., .12, k) * (1. - smoothstep(.6, 1., k));   // chaqnab paydo bo'lib, so'nib yo'qoladi
      return (vec3(1., .9, .78) * tail * .95 + vec3(.9, .95, 1.) * head * 1.5) * env;
    }

    /* Vodiydagi mashinalar. Har bir yo'l: y = y0 + k·(x − x0) + a·sin(f·x + p), x1..x2 oralig'ida.
       Yo'lda n ta mashina, yarmi o'ngga, yarmi chapga yuradi; har aylanishda ba'zilari "chiqmay qoladi",
       shuning uchun oqim tasodifiy ko'rinadi. sc — perspektiva (pastroqdagi, ya'ni yaqinroq yo'l kattaroq va tezroq).
       Mashina yo'l chetida asta paydo bo'ladi va yo'qoladi (daraxt yoki tepalik ortiga kirib ketgandek). */
    vec3 cars(vec2 uv, float y0, float x0, float k, float a, float f, float p,
              float x1, float x2, float n, float spd, float sc, float seed, float t){
      if (uv.x < x1 - .01 || uv.x > x2 + .01) return vec3(0.);
      float ry = y0 + k * (uv.x - x0) + a * sin(f * uv.x + p);
      if (abs(uv.y - ry) > .005 * sc) return vec3(0.);
      vec3  acc = vec3(0.);
      float L   = x2 - x1 + .04;
      for (int j = 0; j < 6; j++) {
        float fj  = float(j);
        if (fj >= n) break;
        float dir = mod(fj, 2.) < .5 ? 1. : -1.;
        float v   = spd * (.75 + .5 * hash(vec2(fj + .3, seed * 1.9)));
        float ph  = hash(vec2(seed, fj * 3.7 + 1.)) + dir * t * v / L;
        float cyc = floor(ph), u = fract(ph);
        if (hash(vec2(cyc * 1.31 + fj, seed + 4.4)) < .3) continue;          // bu safar mashina yo'q
        float cx  = x1 - .02 + u * L;
        float cy  = y0 + k * (cx - x0) + a * sin(f * cx + p) + dir * .0008 * sc;   // qarama-qarshi bo'laklar
        vec2  dv  = (uv - vec2(cx, cy)) * vec2(uAspect, 1.) / uPx;            // canvas piksellarida
        if (dot(dv, dv) > 196. * sc * sc) continue;
        float slope = k + a * f * cos(f * cx + p);
        vec2  td  = normalize(vec2(uAspect, slope)) * dir;                    // harakat yo'nalishi (px)
        float al  = dot(dv, td), pe = dot(dv, vec2(-td.y, td.x));
        float r   = max(.75, .85 * sc);
        float head = exp(-dot(dv, dv) / (r * r));
        vec2  tq  = dv + td * 2.3 * sc;
        float tail = exp(-dot(tq, tq) / (r * r * .7));
        float beam = al > 0. ? exp(-pe * pe / (r * r)) * exp(-al / (3. * sc)) * .3 : 0.;
        float fade = smoothstep(x1 - .02, x1 + .012, cx) * (1. - smoothstep(x2 - .012, x2 + .02, cx));
        acc += (vec3(1., .92, .74) * (head + beam) + vec3(1., .16, .07) * tail * .75) * fade;
      }
      return acc;
    }

    void main(){
      vec2  uv = uOffset + vUv * uScale;
      uv.y -= uPan;                                                   // skrolda kamera yuqoriga
      float up = max(-uv.y, 0.);                                      // rasm tepasidan qancha yuqorida
      float t  = uTime;
      vec2  d  = vec2(0.);

      /* 1) Daraxtlar: qimirlamaydigan alohida qatlam. Faqat osmon ustiga chiziladi,
            shuning uchun suzayotgan bulutlar daraxtlar ORTIDAN o'tadi. */
      // shamol: sekin kuchayib-susayadigan zarbalar (maysa va qo'ng'izlar uchun)
      float gust  = .45 + .55 * smoothstep(.15, .85, noise(vec2(t * .12, 3.7)));
      vec2  tuv   = vec2(abs(uv.x), uv.y);
      vec4  tr    = tuv.x < .25 ? texture2D(uTree, vec2(tuv.x / .25, clamp(tuv.y, 0., 1.))) : vec4(0.);

      /* 2) Maysalar: choynak ortida va mototsikldan o'ngda */
      float g1 = box(uv, vec4(.452, .728, .508, .766), .005) * clamp((.766 - uv.y) / .03, 0., 1.);
      float g2 = box(uv, vec4(.735, .752, 1.01, .790), .006) * clamp((.790 - uv.y) / .03, 0., 1.);
      float gm = g1 + g2;
      if (gm > .001) {
        float dark = 1. - smoothstep(.07, .16, lum(tex(uv)));         // faqat to'q maysa tolalari
        float gw = sin(t * 1.6 + uv.x * 140.) * .6 + (noise(vec2(uv.x * 60., t * .9)) - .5) * 1.2;
        d.x += gw * .0011 * gm * dark * (.7 + .3 * gust);
      }

      vec2 suv = uv - d;
      vec3 col;

      /* 3) Bulutlar haqiqatan suzadi: osmon = joyida turgan yorug'lik gradienti × siljiydigan bulut qatlami.
            Bulut qatlami faqat daraxtlardan o'ngdagi ochiq osmondan olingan (x >= CLOUD_X0) va choksiz
            takrorlanadi (davri CLOUD_P), bulut quyoshga yaqinlashsa o'sha joy rangida yoritiladi. Kichik, to'planmaydigan to'lqinlanish bulutni "qotgan rasm" qilmaydi. */
      col = tex(suv);
      float skyM = 1. - smoothstep(.505, .535, uv.y);                   // ufq, oyna (tepasi y≈.541) va bosh tegmaydi
      float cloud = 0.;                                                 // yulduzlarni yopish uchun
      if (skyM > .001) {
        float sv   = uv.y / .56;
        vec3  base = texture2D(uSkyBase, vec2(clamp(uv.x, 0., 1.), max(sv, 0.))).rgb;
        vec2  q    = uv * vec2(3., 7.);
        vec2  wob  = (vec2(noise(q + t * .045), noise(q + 11. - t * .04)) - .5) * vec2(.0035, .0018);
        float cx   = (uv.x - CLOUD_X0 - t * .0055 + wob.x) / CLOUD_P;   // shamol chapdan o'ngga
        cx         = mix(cx, fract(cx), uFract);                        // WebGL1: qo'lda takrorlash
        // rasm tepasidan yuqorida bulutlar oynadagidek davom etadi va asta siyraklashadi
        vec3  R    = texture2D(uClouds, vec2(cx, clamp(abs(sv) + wob.y, 0., 1.))).rgb * 2.;
        R          = 1. + (R - 1.) * (.92 + .16 * noise(uv * 2.2 + vec2(t * .02, 0.)));  // qalinligi sekin o'zgaradi
        R          = 1. + (R - 1.) * (1. - smoothstep(0., .42, up));
        cloud      = clamp(abs(lum(R) - 1.) * 5., 0., 1.);
        // yuqoriga qarab osmon tungi ko'k rangga o'tadi
        vec3 night = mix(vec3(.085, .10, .17), vec3(.018, .03, .058), smoothstep(.12, 1.1, up));
        base = mix(base, night, smoothstep(-.08, .55, -uv.y));
        col = mix(col, base * R, skyM);
      }

      /* Tungi osmon: yulduzlar (rasm tepasidan boshlab paydo bo'ladi, bulut ortida ko'rinmaydi) */
      /* Tun: rasm qorayadi va sovuq ko'k tusga kiradi (chiroqlar, yulduzlar keyinroq qo'shiladi) */
      if (uNight > .001) {
        // tun tushgan sari quyosh diski va uning yorqin halosi ufq rangi bilan almashadi
        float sdN = length((uv - SUN) * vec2(1.778, 1.));
        float sunM = (1. - smoothstep(.019, .036, sdN)) * smoothstep(.0, .6, uNight);   // disk + qorong'i chet halqasi
        if (sunM > .001) {
          float dx = .026;                                         // disk chetidan tashqaridagi ufq
          vec3 sl = tex(vec2(SUN.x - dx, uv.y)), sr = tex(vec2(SUN.x + dx, uv.y));
          vec3 fill = mix(sl, sr, clamp((uv.x - SUN.x + dx) / (2. * dx), 0., 1.));
          col = mix(col, fill, sunM);
        }
        float g = lum(col);
        vec3 nc = g * vec3(.40, .50, .78) * .62 + col * .10;
        col = mix(col, nc, uNight * (1. - smoothstep(0., .35, up) * .7));   // tepadagi tungi osmon allaqachon qorong'i
      }

      float starZ = smoothstep(.0, .3, -uv.y + .04) * (1. - cloud * .9);
      // tunda yulduzlar ufqqacha tushadi (tog'lar ustida emas)
      starZ = max(starZ, uNight * (1. - smoothstep(.46, .56, uv.y)) * (1. - cloud * .9) * .85);
      if (starZ > .001) {
        // osmonga yopishgan (qimirlamaydigan) yulduzlar — siyrak; ufqqa yaqinlashgan sari yana kamayadi
        float lowSky = smoothstep(.05, .45, -uv.y + .45);                // 1 — baland osmon, 0 — ufq yaqini
        vec2 sp = vec2(uv.x * uAspect, uv.y);
        vec3 st = starLayer(sp, 260., mix(.996, .989, lowSky), 1.0, .5, t)
                + starLayer(sp + 3.7, 95., mix(.992, .982, lowSky), 1.4, .9, t)
                + starLayer(sp + 9.1, 34., mix(.985, .968, lowSky), 2.0, 1.15, t);
        col += st * starZ;
        col += constellations(sp, t) * starZ;                            // haqiqiy yulduz turkumlari

        // chuqurlik: kamera tomon suzayotgan yulduzlar va xira tuman — FAQAT baland osmonda
        // (landshaft ustida suzayotgan yulduz "havoda uchib yurgandek" ko'rinadi)
        float deepM = smoothstep(.12, .45, up) * (1. - cloud);
        if (deepM > .001) {
          vec2 sp2 = (vUv - .5) * vec2(uRes.x / uRes.y, 1.);
          col += depthStars(sp2, t) * deepM;
          vec2 np  = sp2 - uMouse * .012 - vec2(0., uPanS * .85);
          float nb = fbm(np * 2.1 + vec2(t * .004, -t * .002));
          float nb2 = fbm(np * 4.3 + 7.3 - vec2(t * .006, 0.));
          col += (vec3(.30, .26, .55) * smoothstep(.48, .78, nb) + vec3(.18, .30, .48) * smoothstep(.55, .85, nb2) * .7)
                 * .06 * deepM;
        }

        // uchar yulduz: faqat yulduzlar ko'rinadigan joyda, bulut ortida ko'rinmaydi
        vec2 mp = (vUv - .5) * vec2(uRes.x / uRes.y, 1.);
        col += meteor(mp, t) * clamp(starZ * 1.3, 0., 1.);
      }

      /* 4) Shahar chiroqlari: atrofidan yorug'roq nuqtalarni topib, har birini o'z ritmida miltillatamiz */
      float cityM = box(uv, vec4(-.01, .648, 1.01, .79), .01);
      cityM *= 1. - box(uv, vec4(.352, .58, .452, .83), .004);   // yigit
      cityM *= 1. - box(uv, vec4(.440, .755, .50, .83), .004);   // choynak va piyola
      cityM *= 1. - box(uv, vec4(.505, .555, .735, .83), .004);  // mototsikl (g'ildirak chetlari, raqam)
      float sd = length((uv - SUN) * vec2(1.778, 1.));
      cityM *= smoothstep(.035, .07, sd);                        // quyosh atrofi emas
      if (cityM > .001) {
        vec3  c0 = tex(uv);
        vec2  o  = uTexel * 2.5;
        vec3  n1 = tex(uv + vec2(o.x, 0.)), n2 = tex(uv - vec2(o.x, 0.));
        vec3  n3 = tex(uv + vec2(0., o.y)), n4 = tex(uv - vec2(0., o.y));
        vec3  avgC = (n1 + n2 + n3 + n4) * .25;
        // nuqtali chiroq = barcha qo'shnilaridan yorug'roq (silueta chegarasi emas)
        float maxN  = max(max(lum(n1), lum(n2)), max(lum(n3), lum(n4)));
        float spark = smoothstep(.015, .08, lum(c0) - maxN) * cityM;
        vec2  cell  = floor(uv / (uTexel * 5.));
        float r     = hash(cell);
        float tw    = pow(.5 + .5 * sin(t * (.8 + r * 2.6) + r * 60.), 1.5);
        float off   = step(.93, hash(cell + floor(t * .7 + r * 5.)));   // ba'zan o'chib qoladi
        float k     = mix(.3, 1.35, tw) * (1. - off * .8);
        // xiralashganda fondan qorong'iroq bo'lib ketmaydi
        vec3  lit   = max(c0 * k, avgC) + vec3(1., .82, .55) * tw * (1. - off) * .07;
        lit *= 1. + uNight * .35;                                    // tunda chiroqlar yorqinroq
        col = mix(col, lit, spark);
      }

      /* Vodiydagi mashinalar: yo'llar shahar chiroqlari qatorlari bo'ylab, yigit/mototsikl ortida ko'rinmaydi */
      if (cityM > .001 && uv.y > .655 && uv.y < .735) {
        vec3 cr = cars(uv, .6655, .662, .000, .010,  9., 1.0, .27,  .99, 6., .0025, .75, 1., t)   // uzoqdagi katta yo'l
                + cars(uv, .6850, .200, -.012, .004, 14., 2.0, .11,  .335, 4., .0040, .90, 2., t)  // chapdagi chiroqlar qatori
                + cars(uv, .7120, .200, -.020, .003, 12., .7,  .12,  .32,  3., .0048, 1.0, 3., t)  // chapda, yaqinroq
                + cars(uv, .7000, .800, -.055, .006, 11., .5,  .74,  1.0,  4., .0060, 1.05, 4., t) // o'ngda
                + cars(uv, .7220, .900, -.030, .004, 17., 1.3, .80,  1.0,  3., .0075, 1.25, 5., t);// o'ngda, eng yaqin
        col += cr * cityM * (.75 + .45 * uNight);
      }

      /* Daraxt qatlami fon ustiga */
      col = mix(col, tr.rgb, tr.a);

      /* 7) Yonar qo'ng'izlar: odatda 1–2 tasi ko'rinadi. Har biri tasodifiy joyda paydo bo'ladi
            (daraxtlar tagida yoki o'ngdagi maysa ustida), asta uchib yuradi, o'z ritmida yonib-o'chadi
            va bir muddatdan keyin yo'qolib, boshqa joyda yangisi chiqadi. Daraxtdan oldinda uchadi. */
      for (int i = 0; i < 2; i++) {
        float fi    = float(i);
        float per   = 13. + fi * 4.3;                                   // har birining o'z hayot sikli
        float cyc   = t / per + fi * .5;
        float ci    = floor(cyc), cp = fract(cyc);
        float alive = smoothstep(0., .06, cp) * (1. - smoothstep(.68, .76, cp));
        if (alive < .001) continue;
        vec2  rnd   = vec2(hash(vec2(ci + 1.3, fi * 7.1 + 2.)), hash(vec2(fi * 3.3 + 5., ci + 4.2)));
        float side  = step(.45, hash(vec2(ci * 1.7 + .5, fi + 9.)));
        vec2  base  = mix(vec2(.05 + rnd.x * .25, .64 + rnd.y * .15),  // daraxtlar tagi
                          vec2(.75 + rnd.x * .21, .69 + rnd.y * .10),  // o'ngdagi maysa
                          side);
        float tt    = t * .2 + fi * 10. + ci * 3.1;
        vec2  fp    = base
                    + (vec2(noise(vec2(tt, fi * 5.)), noise(vec2(fi * 5. + 3., tt * 1.2))) - .5) * vec2(.07, .045)
                    + vec2(sin(tt * 2.3 + fi), cos(tt * 1.7 + fi * 2.)) * vec2(.004, .004);
        float bp    = fract(t / (2.4 + fi * .7) + rnd.x);               // chaqnash ritmi
        float blink = smoothstep(0., .1, bp) * (1. - smoothstep(.28, .55, bp));
        blink       = .06 + .94 * blink;
        vec2  dv    = (uv - fp) * vec2(uAspect, 1.);
        float d2    = dot(dv, dv);
        float rc    = uPx * 2.1, rh = uPx * 17.;
        float glow  = exp(-d2 / (rc * rc)) * 1.15 + exp(-d2 / (rh * rh)) * .36;
        col += vec3(.82, 1., .42) * glow * blink * alive * (.85 + .35 * uNight);
      }

      /* 5) Quyosh sekin "nafas oladi" */
      col += vec3(1., .6, .35) * exp(-sd * 28.) * (.5 + .5 * sin(t * .7)) * .05 * (1. - uNight);

      /* 6) Piyoladan ko'tarilayotgan bug' */
      vec2  sp = (uv - vec2(.4545, .795)) * vec2(1.778, 1.);
      float hy = -sp.y;
      if (hy > 0. && hy < .08 && abs(sp.x) < .045) {
        float fade = smoothstep(0., .012, hy) * (1. - smoothstep(.018, .075, hy));
        float steam = 0.;
        for (int i = 0; i < 2; i++) {                                   // ikki ingichka tola
          float fi = float(i);
          float sx = sp.x + (fi - .5) * .006
                   - sin(hy * 55. - t * 1.1 + fi * 2.3) * .005 * (hy / .03)
                   - (noise(vec2(hy * 20. - t * .5, t * .12 + fi * 7.)) - .5) * .016 * (hy / .04);
          float wd = .0016 + hy * .09;                                  // yuqoriga qarab tarqaladi
          float core = exp(-sx * sx / (wd * wd));
          float n = smoothstep(.42, .75, fbm(vec2(sp.x * 90. + fi * 5. + t * .2, hy * 32. - t * 1.3)));
          steam += core * n;
        }
        col += vec3(.95, .92, .88) * steam * fade * .2 * (1. - uNight * .6);
      }

      gl_FragColor = vec4(col, 1.);
    }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  let prog, uni = {};
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn('[hero-scene] shader xatosi:', e);
    return;
  }
  gl.useProgram(prog);
  ['uTex', 'uTree', 'uClouds', 'uSkyBase', 'uScale', 'uOffset', 'uTexel', 'uTime', 'uFract', 'uPan', 'uPx', 'uAspect', 'uNight', 'uRes', 'uMouse', 'uPanS'].forEach(n => uni[n] = gl.getUniformLocation(prog, n));

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); // bitta katta uchburchak
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  /* ---------------- Rasmlar → teksturalar ----------------
   * hero.jpg        — asosiy rasm: shader foni, CSS foni va WebGL bo'lmagandagi zaxira (bir marta yuklanadi)
   * hero-trees.png  — daraxtlarning osmon ustidagi qismi, shaffof fonda (rasmning chap 25%)
   * hero-clouds.jpg — bulutlar qatlami (osmon / gradient nisbati, choksiz takrorlanadi)
   * hero-skybase.png — osmonning joyida turgan yorug'lik gradienti */
  const load = src => { const i = new Image(); i.src = src; return i.decode().then(() => i); };
  Promise.all(['hero.jpg', 'hero-trees.png', 'hero-clouds.jpg', 'hero-skybase.png'].map(f => load('assets/' + f)))
    .then(start)
    .catch(err => console.warn('[hero-scene] rasm yuklanmadi:', err));

  let imgW = 1, imgH = 1;

  function upload(unit, img, mips, repeatX) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeatX ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (mips && isGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);           // kichraytirilganda ham tiniq
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
  }

  function start([plate, trees, clouds, skybase]) {
    imgW = plate.naturalWidth; imgH = plate.naturalHeight;
    try {
      upload(0, plate, true);
      upload(1, trees, isGL2);
      // WebGL2: REPEAT + mipmap (choksiz va tiniq); WebGL1 da NPOT REPEAT yo'q — shaderda fract()
      upload(2, clouds, isGL2, isGL2);
      upload(3, skybase, false);
    } catch (e) {
      // file:// orqali ochilganda brauzer rasmni WebGL'ga bermaydi — oddiy fon qoladi
      console.warn('[hero-scene] tekstura bloklandi (sahifani http:// orqali oching):', e);
      return;
    }
    gl.uniform1i(uni.uTex, 0);
    gl.uniform1i(uni.uTree, 1);
    gl.uniform1i(uni.uClouds, 2);
    gl.uniform1i(uni.uSkyBase, 3);
    gl.uniform1f(uni.uFract, isGL2 ? 0 : 1);
    gl.uniform2f(uni.uTexel, 1 / imgW, 1 / imgH);

    host.appendChild(canvas);
    resize();
    addEventListener('resize', resize);
    observe();
    requestAnimationFrame(frame);
  }


  /* CSS'dagi "background-size: cover" va "background-position" bilan aynan bir xil kesim */
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    const w = host.clientWidth, h = host.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);

    const pos = getComputedStyle(host).backgroundPosition.split(' ').map(v => v.endsWith('%') ? parseFloat(v) / 100 : .5);
    const ca = w / h, ia = imgW / imgH;
    let sx = 1, sy = 1;
    if (ca > ia) sy = ia / ca; else sx = ca / ia;
    gl.uniform2f(uni.uScale, sx, sy);
    gl.uniform2f(uni.uOffset, (1 - sx) * pos[0], (1 - sy) * (pos[1] ?? .5));
    gl.uniform1f(uni.uPx, sy / canvas.height);
    gl.uniform2f(uni.uRes, canvas.width, canvas.height);
    hostH = h;
    gl.uniform1f(uni.uAspect, ia);
    uvPerPx = sy / h;
  }
  let uvPerPx = 0, hostH = 1;

  /* Ko'rinmayotganda (boshqa tab yoki pastga aylantirilgan) to'xtab turadi */
  let visible = true, running = false, shown = false;
  const t0 = performance.now();
  function observe() {
    if (hero && 'IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(hero);
    }
    document.addEventListener('visibilitychange', kick);
  }
  function kick() { if (!running && visible && !document.hidden) requestAnimationFrame(frame); }

  /* Fon butun sahifa ortida doim ko'rinib turadi, shuning uchun 30 kadr/s bilan cheklaymiz:
     harakatlar sekin (bulut, yulduz, chiroqlar) — ko'zga farqi yo'q, GPU/batareya yuklamasi esa ~2 barobar kam.
     Skrol/sichqoncha paytida kamera silliq ergashishi uchun to'liq tezlikda chiziladi. */
  const FRAME_MS = 1000 / 30;
  let lastDraw = -1e9, lastPan = NaN, lastMx = NaN;
  function frame(now) {
    if (!visible || document.hidden) { running = false; return; }
    running = true;
    const s0 = window.heroScene || {};
    const moving = s0.pan !== lastPan || s0.mx !== lastMx;
    lastPan = s0.pan; lastMx = s0.mx;
    if (!moving && now - lastDraw < FRAME_MS - 2) { requestAnimationFrame(frame); return; }
    lastDraw = now;
    gl.uniform1f(uni.uTime, (now - t0) / 1000);
    const sc = window.heroScene || {};
    gl.uniform1f(uni.uPan, (sc.pan || 0) * uvPerPx);
    gl.uniform1f(uni.uNight, sc.night || 0);
    gl.uniform1f(uni.uPanS, (sc.pan || 0) / hostH);
    gl.uniform2f(uni.uMouse, sc.mx || 0, sc.my || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!shown) { shown = true; requestAnimationFrame(() => canvas.classList.add('on')); }
    requestAnimationFrame(frame);
  }
})();
