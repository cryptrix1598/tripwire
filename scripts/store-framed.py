"""Store screenshots in the App Store style: a short headline on deep blue, the real screen below it.
Writes store/framed-1.png ... framed-5.png (1280x800, what the Chrome Web Store asks for)."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 1280, 800
BLUE, WHITE, SOFT = (21, 49, 95), (243, 246, 252), (201, 214, 238)
BOLD = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 52)
SUB = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 26)
SHOTS = [
    ('store/screenshot-1-on-device-pause.png', 'Pauses you before a scam takes your money', 'Checked on your own computer. Nothing is sent.'),
    ('store/screenshot-3-pause-transfer.png', 'New payee on your bank? Five minutes to think', 'Real emergencies can wait five minutes. Scams can\u2019t.'),
    ('store/screenshot-2-call-check-on-device.png', 'Someone on the phone? Tap what they want', 'No typing. A plain answer: hang up, or be careful.'),
    ('store/screenshot-4-family-live.png', 'Family can help, without seeing what you do', 'They see that Tripwire stepped in, never your pages or emails.'),
    ('store/screenshot-5-settings.png', 'Plain words, large text, one clear button', 'In English, Spanish and French. Free, no ads.'),
]

for i, (path, headline, sub) in enumerate(SHOTS, 1):
    canvas = Image.new('RGB', (W, H), BLUE)
    d = ImageDraw.Draw(canvas)
    d.text((W / 2, 70), headline, font=BOLD, fill=WHITE, anchor='mm')
    d.text((W / 2, 128), sub, font=SUB, fill=SOFT, anchor='mm')
    shot = Image.open(path).convert('RGB')
    w = 1000
    h = int(shot.height * w / shot.width)
    shot = shot.resize((w, h), Image.LANCZOS)
    top, left = 172, (W - w) // 2
    visible = min(h, H - top + 40)
    shot = shot.crop((0, 0, w, visible))
    mask = Image.new('L', shot.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, visible + 40), radius=18, fill=255)
    shadow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(shadow).rounded_rectangle((left, top + 8, left + w, H + 60), radius=18, fill=110)
    canvas.paste((8, 22, 48), (0, 0), shadow.filter(ImageFilter.GaussianBlur(14)))
    canvas.paste(shot, (left, top), mask)
    canvas.save(f'store/framed-{i}.png')
    print('framed', i)
