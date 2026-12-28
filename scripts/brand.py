#!/usr/bin/env python3
"""Product name: the old demo name (Mali Tea) becomes POS Craft. make-app.py runs rebrand() on the app it builds.
Run this file with a folder to rename every text file in it once:  python3 scripts/brand.py <folder>"""
import pathlib, sys

# order matters: longer and more specific first
PAIRS = [
    ('Mali Tea Pro', 'POS Craft Pro'),
    ('Mali Tea', 'POS Craft'),
    ('Mali Wallet', 'Shop Wallet'),
    ('Mali canvas tote', 'Canvas tote'),
    ('Mali Trading Co., Ltd.', 'Your Company Co., Ltd.'),
    ('__mali', '__poscraft'),
    ('Mali Member', 'Member'),
    ("'MALI', ", "'PAY', "),            # the wallet's payment-method badge
    ('>MALI<', '>TEA<'),                 # the word on the drawn cups
    ('demo · ชามะลิ', 'demo'),
    ('<small>ชามะลิ</small>', ''),
    ('placeholder="ชามะลิ"', 'placeholder="ร้านชาของฉัน"'),
    ('placeholder="POS Craft"', 'placeholder="My Tea Shop"'),
    ('mali-tea-demo', '\x00DEMO\x00'),   # the demo folder keeps its name
    ('YOUR-GITHUB-NAME/mali-tea', 'pinkmerry/pos-craft'),
    ('YOUR-GITHUB-NAME%2Fmali-tea', 'pinkmerry%2Fpos-craft'),
    ('mali-tea', 'pos-craft'),
    ('MaliDB', 'PosCraftDB'),
    ('mali-db', 'pos-craft-db'),
    ('X-Mali-', 'X-PosCraft-'),
    ('x-mali-', 'x-poscraft-'),
    ('text/x-mali', 'text/x-poscraft'),
    ('malitea', 'poscraft'),
    ('mali.db', 'poscraft.db'),
    ('MALI_', 'PC_'),
    ('mali_', 'pc_'),
    ('mali-', 'pc-'),
    ('\x00DEMO\x00', 'mali-tea-demo'),
    # other brands named in comments and the About text
    ('It follows the HEYTEA and Chagee mini program flow', 'It follows the order-ahead mini program flow used by big tea chains'),
    ('(Luckin-style wait)', '(wait worked out from cup time)'),
    ('like Luckin: cup time', 'from cup time'),
]


def rebrand(text):
    for a, b in PAIRS:
        text = text.replace(a, b)
    return text


if __name__ == '__main__':
    root = pathlib.Path(sys.argv[1])
    skip = {'qrcode.js', 'brand.py', 'make-app.py'}
    for p in sorted(root.rglob('*')):
        if not p.is_file() or p.name in skip or '.git' in p.parts or p.suffix in {'.png', '.jpg', '.webp', '.gz', '.zip'}:
            continue
        try:
            t = p.read_text()
        except UnicodeDecodeError:
            continue
        n = rebrand(t)
        if n != t:
            p.write_text(n)
            print('renamed in', p.relative_to(root))
    for p in sorted(root.rglob('*mali*')):
        q = p.with_name(rebrand(p.name).replace('mali', 'pos-craft'))
        p.rename(q)
        print('file', p.relative_to(root), '->', q.relative_to(root))
