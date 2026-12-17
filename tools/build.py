"""shohr.uz uchun joylash paketini yig'adi (GitHub Pages).

Odatda buni qo'lda ishga tushirish shart emas: main tarmog'iga push qilinganda
.github/workflows/deploy.yml shu skriptni ishga tushiradi va dist/ ni GitHub Pages'ga joylaydi.
Lokal tekshirish uchun (loyiha papkasidan):
    python tools/build.py

Natija:
    dist/  — saytga chiqadigan fayllar (faqat sayt fayllari: tools/, .github/, .claude/ kirmaydi)

Nima qiladi:
    • kerakli fayllarni dist/ ga ko'chiradi;
    • index.html dagi js/hero-scene.js manziliga ?v=<xesh> qo'shadi — skript o'zgarsa,
      brauzerlar eski keshlangan nusxani emas, yangisini yuklaydi;
    • sitemap.xml dagi <lastmod> ni bugungi sanaga yangilaydi;
    • barcha havola qilingan fayllar mavjudligini tekshiradi.
Faqat Python standart kutubxonasi kerak.
"""
import datetime, hashlib, os, re, shutil, sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DIST = os.path.join(ROOT, 'dist')

FILES = ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'resume.pdf',
         'favicon.ico', 'favicon.svg', 'apple-touch-icon.png']
DIRS = ['assets', 'js']


def read(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read()


def write(p, s):
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)


def main():
    missing = [f for f in FILES + DIRS if not os.path.exists(os.path.join(ROOT, f))]
    if missing:
        sys.exit('topilmadi: ' + ', '.join(missing))

    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST)
    for f in FILES:
        shutil.copy2(os.path.join(ROOT, f), os.path.join(DIST, f))
    for d in DIRS:
        shutil.copytree(os.path.join(ROOT, d), os.path.join(DIST, d))

    # keshni yangilash uchun versiya
    js = os.path.join(DIST, 'js', 'hero-scene.js')
    ver = hashlib.sha256(open(js, 'rb').read()).hexdigest()[:10]
    idx = os.path.join(DIST, 'index.html')
    html = read(idx)
    if html.count('src="js/hero-scene.js"') != 1:
        sys.exit('index.html da src="js/hero-scene.js" topilmadi')
    html = html.replace('src="js/hero-scene.js"', f'src="js/hero-scene.js?v={ver}"')
    write(idx, html)

    sm = os.path.join(DIST, 'sitemap.xml')
    write(sm, re.sub(r'<lastmod>[^<]*</lastmod>', f'<lastmod>{datetime.date.today().isoformat()}</lastmod>', read(sm)))

    # havola qilingan lokal fayllar mavjudmi
    refs = set(re.findall(r'(?:src|href)="(?!https?:|mailto:|#|data:)([^"?#]+)', html))
    refs |= set(re.findall(r"url\('(?!data:)([^')]+)'\)", html))
    refs |= {'assets/' + n for n in re.findall(r"'([\w-]+\.(?:jpg|png))'", read(js))}
    refs |= set(r.lstrip('/') for r in re.findall(r"(?:src|href|url\()=?['\"]?(/[^'\")]+)", read(os.path.join(DIST, '404.html'))) if r != '/')
    broken = sorted(r for r in refs if not os.path.isfile(os.path.join(DIST, r)))
    if broken:
        sys.exit('mavjud bo\'lmagan fayllarga havola: ' + ', '.join(broken))

    total, n = 0, 0
    for base, _, files in os.walk(DIST):
        for f in files:
            total += os.path.getsize(os.path.join(base, f)); n += 1

    print(f'tayyor: {n} ta fayl, {total / 1024 / 1024:.2f} MB')
    print(f'  papka : {DIST}')
    print(f'  hero-scene.js versiyasi: {ver}, tekshirilgan havolalar: {len(refs)}')


if __name__ == '__main__':
    main()
