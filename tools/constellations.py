"""Farg'ona osmonidagi haqiqiy yulduz turkumlarini hero osmoniga joylaydi.

Skript har bir yulduzning haqiqiy koordinatasidan (RA/Dec, J2000) berilgan sana va vaqtda Farg'onadan
ko'rinadigan balandlik/azimutini hisoblaydi, ularni rasmdagi osmonga proyeksiya qiladi va natijani
js/hero-scene.js ichidagi `// <generated ...>` ... `// </generated>` belgilari orasiga yozadi.

Ishlatish (loyiha papkasidan):
    python tools/constellations.py                              # standart: 2026-09-15 21:00
    python tools/constellations.py --date 2026-07-20 --time 23:30
    python tools/constellations.py --dry-run                    # faylni o'zgartirmay, faqat hisobotni ko'rsatadi

Faqat Python standart kutubxonasi kerak. Keyin brauzerda sahifani yangilang (Ctrl+F5).

Kamera: quyosh rasmda botayotgan joyidan kelib chiqib, o'sha kungi quyosh botish azimutiga moslanadi.
Osmon koordinatasi (shaderdagi `sp`): X = uv.x * aspect, Y = uv.y  (rasm balandligi birligida, y pastga).
Proyeksiya (ko'rish markazi atrofida sinusoidal):  X = Xc + dAz * cos(alt) / F,   Y = HY - alt / F
"""
import argparse, math, os, sys

ap = argparse.ArgumentParser(description="Farg'ona osmonidagi yulduz turkumlarini hero-scene.js ga yozadi")
ap.add_argument('--date', default='2026-09-15', help='sana, YYYY-MM-DD (standart: 2026-09-15)')
ap.add_argument('--time', default='21:00', help="mahalliy vaqt (UTC+5), HH:MM (standart: 21:00)")
ap.add_argument('--dry-run', action='store_true', help="hero-scene.js ni o'zgartirmaslik")
args = ap.parse_args()

Y_, M_, D_ = map(int, args.date.split('-'))
hh_, mm_ = map(int, args.time.split(':'))
TZ = 5                          # O'zbekiston vaqti, UTC+5

LAT, LON = 40.386, 71.786       # Farg'ona
ASPECT = 2720 / 1530            # assets/hero.jpg nisbati
HY = .635                       # rasmdagi ko'z darajasidagi ufq (quyosh markazi .623 undan ~0.5° yuqorida)
F = math.radians(45)            # bitta rasm balandligi = 45°
SUN_X = .7304 * ASPECT          # quyoshning rasmdagi o'rni (hero-scene.js dagi SUN bilan bir xil)
HERE = os.path.dirname(os.path.abspath(__file__))
TARGET = os.path.join(HERE, '..', 'js', 'hero-scene.js')

# J2000: name, RA (h m s), Dec (d m s), V mag, B-V
CAT = {
 'Boötes': [
  ('Arcturus', (14,15,39.7), (19,10,57), -.05, 1.23), ('Izar', (14,44,59.2), (27,4,27), 2.37, .97),
  ('Muphrid', (13,54,41.1), (18,23,52), 2.68, .58), ('Seginus', (14,32,4.7), (38,18,30), 3.03, .19),
  ('Nekkar', (15,1,56.8), (40,23,26), 3.50, .97), ('delta Boo', (15,15,30.2), (33,18,53), 3.47, .95),
  ('rho Boo', (14,31,49.8), (30,22,17), 3.57, 1.30), ('zeta Boo', (14,41,8.9), (13,43,42), 3.78, .05)],
 'Corona Borealis': [
  ('Alphecca', (15,34,41.3), (26,42,53), 2.23, -.02), ('beta CrB', (15,27,49.7), (29,6,21), 3.68, .28),
  ('theta CrB', (15,32,55.8), (31,21,33), 4.14, -.12), ('gamma CrB', (15,42,44.6), (26,17,44), 3.81, .0),
  ('delta CrB', (15,49,35.6), (26,4,6), 4.63, .80), ('epsilon CrB', (15,57,35.3), (26,52,40), 4.15, 1.23)],
 'Hercules': [
  ('zeta Her', (16,41,17.2), (31,36,10), 2.81, .65), ('eta Her', (16,42,53.8), (38,55,20), 3.48, .92),
  ('pi Her', (17,15,2.8), (36,48,33), 3.16, 1.44), ('epsilon Her', (17,0,17.4), (30,55,35), 3.92, -.01),
  ('Kornephoros', (16,30,13.2), (21,29,23), 2.77, .94), ('Rasalgethi', (17,14,38.9), (14,23,25), 3.1, 1.44),
  ('delta Her', (17,15,1.9), (24,50,21), 3.14, .08), ('mu Her', (17,46,27.5), (27,43,14), 3.42, .75),
  ('theta Her', (17,56,15.2), (37,15,2), 3.86, 1.35), ('iota Her', (17,39,27.9), (46,0,23), 3.80, -.18),
  ('tau Her', (16,19,44.4), (46,18,48), 3.89, -.15), ('xi Her', (17,57,45.9), (29,14,52), 3.70, .94)],
 'Lyra': [
  ('Vega', (18,36,56.3), (38,47,1), .03, .0), ('epsilon Lyr', (18,44,20.3), (39,40,12), 4.67, .17),
  ('zeta Lyr', (18,44,46.4), (37,36,18), 4.36, .19), ('delta2 Lyr', (18,54,30.3), (36,53,55), 4.30, 1.68),
  ('Sulafat', (18,58,56.6), (32,41,22), 3.24, -.05), ('Sheliak', (18,50,4.8), (33,21,46), 3.52, .0)],
 'Cygnus': [
  ('Deneb', (20,41,25.9), (45,16,49), 1.25, .09), ('Sadr', (20,22,13.7), (40,15,24), 2.23, .67),
  ('Gienah', (20,46,12.7), (33,58,13), 2.48, 1.03), ('delta Cyg', (19,44,58.5), (45,7,51), 2.87, -.03),
  ('Albireo', (19,30,43.3), (27,57,35), 3.05, 1.13), ('eta Cyg', (19,56,18.4), (35,5,0), 3.89, 1.02),
  ('zeta Cyg', (21,12,56.2), (30,13,37), 3.21, .99)],
 'Aquila': [
  ('Altair', (19,50,47.0), (8,52,6), .76, .22), ('Tarazed', (19,46,15.6), (10,36,48), 2.72, 1.52),
  ('Alshain', (19,55,18.8), (6,24,24), 3.71, .86), ('zeta Aql', (19,5,24.6), (13,51,48), 2.99, .01),
  ('delta Aql', (19,25,29.9), (3,6,53), 3.36, .32), ('theta Aql', (20,11,18.3), (0,-49,-17), 3.23, -.07),
  ('lambda Aql', (19,6,14.9), (-4,-52,-57), 3.44, -.09)],
 'Ophiuchus': [
  ('Rasalhague', (17,34,56.1), (12,33,36), 2.08, .16), ('Sabik', (17,10,22.7), (-15,-43,-29), 2.43, .06),
  ('zeta Oph', (16,37,9.5), (-10,-34,-2), 2.54, .02), ('Yed Prior', (16,14,20.7), (-3,-41,-39), 2.74, 1.58),
  ('kappa Oph', (16,57,40.1), (9,22,30), 3.20, 1.15), ('Cebalrai', (17,43,28.4), (4,34,2), 2.76, 1.16),
  ('Yed Posterior', (16,18,19.3), (-4,-41,-33), 3.24, .97), ('nu Oph', (17,59,1.6), (-9,-46,-25), 3.32, .99)],
 'Serpens': [
  ('Unukalhai', (15,44,16.1), (6,25,32), 2.63, 1.17), ('beta Ser', (15,46,11.3), (15,25,19), 3.67, .07),
  ('delta Ser', (15,34,48.1), (10,32,19), 3.80, .26), ('epsilon Ser', (15,50,48.9), (4,28,40), 3.71, .15),
  ('gamma Ser', (15,56,27.2), (15,39,42), 3.85, .48), ('mu Ser', (15,49,37.2), (-3,-25,-49), 3.54, -.04)],
 'Scorpius': [
  ('Antares', (16,29,24.5), (-26,-25,-55), 1.06, 1.83), ('Dschubba', (16,0,20.0), (-22,-37,-18), 2.29, -.12),
  ('Acrab', (16,5,26.2), (-19,-48,-20), 2.62, -.07), ('pi Sco', (15,58,51.1), (-26,-6,-51), 2.89, -.18),
  ('sigma Sco', (16,21,11.3), (-25,-35,-34), 2.89, .13), ('tau Sco', (16,35,52.9), (-28,-12,-58), 2.82, -.25),
  ('epsilon Sco', (16,50,9.8), (-34,-17,-36), 2.29, 1.15), ('mu1 Sco', (16,51,52.2), (-38,-2,-51), 3.0, -.2)],
 'Libra': [
  ('Zubeneschamali', (15,17,0.4), (-9,-22,-59), 2.61, -.11), ('Zubenelgenubi', (14,50,52.7), (-16,-2,-30), 2.75, .15),
  ('sigma Lib', (15,4,4.2), (-25,-16,-55), 3.29, 1.70), ('gamma Lib', (15,35,31.6), (-14,-47,-22), 3.91, 1.01)],
 'Draco': [
  ('Eltanin', (17,56,36.4), (51,29,20), 2.23, 1.52), ('Rastaban', (17,30,26.0), (52,18,5), 2.79, .98),
  ('xi Dra', (17,53,31.7), (56,52,21), 3.75, 1.18), ('nu Dra', (17,32,16.0), (55,11,3), 4.88, .26),
  ('delta Dra', (19,12,33.3), (67,39,42), 3.07, 1.0), ('zeta Dra', (17,8,47.2), (65,42,53), 3.17, -.12),
  ('eta Dra', (16,23,59.5), (61,30,51), 2.73, .91), ('Edasich', (15,24,55.8), (58,57,58), 3.29, 1.16),
  ('Thuban', (14,4,23.4), (64,22,33), 3.65, -.05)],
 'Ursa Major': [
  ('Dubhe', (11,3,43.7), (61,45,3), 1.79, 1.07), ('Merak', (11,1,50.5), (56,22,57), 2.37, -.02),
  ('Phecda', (11,53,49.8), (53,41,41), 2.44, .0), ('Megrez', (12,15,25.6), (57,1,57), 3.31, .08),
  ('Alioth', (12,54,1.7), (55,57,35), 1.77, -.02), ('Mizar', (13,23,55.5), (54,55,31), 2.27, .02),
  ('Alkaid', (13,47,32.4), (49,18,48), 1.86, -.19)],
}

def hms(t): return (t[0] + t[1] / 60 + t[2] / 3600) * 15
def dms(t):
    s = -1 if (t[0] < 0 or t[1] < 0 or t[2] < 0) else 1
    return s * (abs(t[0]) + abs(t[1]) / 60 + abs(t[2]) / 3600)

def jd(y, m, d, hh, mm):
    if m <= 2: y -= 1; m += 12
    A = y // 100; B = 2 - A + A // 4
    return int(365.25 * (y + 4716)) + int(30.6001 * (m + 1)) + d + B - 1524.5 + (hh + mm / 60) / 24

def lst_deg(J):
    T = (J - 2451545.0) / 36525
    g = 280.46061837 + 360.98564736629 * (J - 2451545) + .000387933 * T * T
    return (g + LON) % 360

def altaz(ra, dec, lst):
    H = math.radians((lst - ra) % 360); d = math.radians(dec); p = math.radians(LAT)
    alt = math.asin(math.sin(d) * math.sin(p) + math.cos(d) * math.cos(p) * math.cos(H))
    az = math.atan2(-math.sin(H) * math.cos(d), math.sin(d) * math.cos(p) - math.cos(d) * math.sin(p) * math.cos(H))
    return math.degrees(alt), math.degrees(az) % 360

def sun_radec(J):
    n = J - 2451545.0
    L = (280.46 + .9856474 * n) % 360; g = math.radians((357.528 + .9856003 * n) % 360)
    lam = math.radians(L + 1.915 * math.sin(g) + .02 * math.sin(2 * g)); eps = math.radians(23.439)
    ra = math.degrees(math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam))) % 360
    dec = math.degrees(math.asin(math.sin(eps) * math.sin(lam)))
    return ra, dec

# sunset azimuth on that date -> camera centre azimuth (sun is .41 height-units right of centre in the photo)
J0 = jd(Y_, M_, D_, 0, 0)
best = None
for mins in range((15 - TZ) * 60, (21 - TZ) * 60):       # mahalliy 15:00..21:00 oralig'ida qidiriladi
    J = J0 + mins / 1440
    ra, dec = sun_radec(J); a, z = altaz(ra, dec, lst_deg(J))
    if best is None or abs(a + .833) < abs(best[0] + .833): best = (a, z, mins)
sun_az = best[1]
AZ0 = sun_az - math.degrees((SUN_X - ASPECT / 2) * F)
XC = ASPECT / 2
print(f'sunset at {best[2]//60 + TZ:02d}:{best[2]%60:02d} local, az {sun_az:.1f}; camera centre az {AZ0:.1f}', file=sys.stderr)

J = jd(Y_, M_, D_, 0, 0) + ((hh_ - TZ) * 60 + mm_) / 1440; LST = lst_deg(J)
print(f'LST {LST/15:.2f} h', file=sys.stderr)

def project(alt, az):
    daz = ((az - AZ0 + 540) % 360) - 180
    return XC + math.radians(daz) * math.cos(math.radians(alt)) / F, HY - math.radians(alt) / F

X_MIN, X_MAX = -.35, ASPECT + .35        # a bit beyond the photo for very wide screens
out = {}
for cname, stars in CAT.items():
    vis = []
    for (nm, ra, dec, mag, bv) in stars:
        a, z = altaz(hms(ra), dms(dec), LST)
        X, Y = project(a, z)
        ok = a > 1.5 and X_MIN < X < X_MAX
        vis.append((nm, a, z, X, Y, mag, bv, ok))
    n_ok = sum(v[-1] for v in vis)
    print(f'{cname:16s} {n_ok}/{len(stars)} visible  ' + ' '.join(f'{v[0]}({v[1]:.0f},{v[2]:.0f})' for v in vis[:3]), file=sys.stderr)
    if n_ok >= max(3, int(.6 * len(stars))):
        out[cname] = [v for v in vis if v[-1]]

def bv_rgb(bv):
    stops = [(-.3, (.66, .78, 1.)), (0., (.82, .88, 1.)), (.4, (1., .98, .94)), (.8, (1., .92, .78)),
             (1.2, (1., .82, .62)), (1.8, (1., .66, .46))]
    bv = max(-.3, min(1.8, bv))
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if a <= bv <= b:
            u = (bv - a) / (b - a); return tuple(ca[i] + (cb[i] - ca[i]) * u for i in range(3))

lines = []
for cname, vis in out.items():
    xs = [v[3] for v in vis]; ys = [v[4] for v in vis]; m = .03
    lines.append(f'      // {cname}: ' + ', '.join(v[0] for v in vis))
    lines.append(f'      if (p.x > {min(xs)-m:.4f} && p.x < {max(xs)+m:.4f} && p.y > {min(ys)-m:.4f} && p.y < {max(ys)+m:.4f}) {{')
    for (nm, a, z, X, Y, mag, bv, ok) in vis:
        b = max(.8, min(1.9, 1.75 - .22 * mag))           # biroz yorqinroq: fondagi eng yorqinlardan ham sal ustun
        rpx = 1.35 + 1.25 * max(0, min(1, (4.7 - mag) / 4.7))
        r, g, bl = bv_rgb(bv)
        lines.append(f'        acc += cstar(p, vec2({X:.4f}, {Y:.4f}), {b:.2f}, {rpx:.2f}, vec3({r:.2f}, {g:.2f}, {bl:.2f}), t);   // {nm}')
    lines.append('      }')
block = '\n'.join(lines) + '\n'
print('constellations:', ', '.join(f'{k} ({len(v)})' for k, v in out.items()), file=sys.stderr)
print(f'jami yulduzlar: {block.count("cstar(")}', file=sys.stderr)

if args.dry_run:
    sys.exit(0)

START, END = '      // <generated by tools/constellations.py', '      // </generated>'
with open(TARGET, encoding='utf-8', newline='') as f:      # qator oxirlarini (CRLF/LF) o'zgartirmaslik uchun
    s = f.read()
nl = '\r\n' if '\r\n' in s else '\n'
a = s.index(START); a = s.index('\n', a) + 1
b = s.index(END, a)
with open(TARGET, 'w', encoding='utf-8', newline='') as f:
    f.write(s[:a] + block.replace('\n', nl) + s[b:])
print(f'yozildi: {os.path.normpath(TARGET)}', file=sys.stderr)
