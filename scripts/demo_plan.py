"""The demo film's cut list, shared by demo-edit.py (pictures) and demo-voice.py (voice-over).
Each row: scene file in video/raw, start second, seconds kept, caption, voice clip in video/voice, the
clip's offset into the scene. Scenes are trimmed to end about a second after their line."""
FADE = 0.5
PLAN = [
    ('00-hook', 0, 6.5, '', '01', 0.5),
    ('01-problem', 0, 4.5, '', '02', 0.4),
    ('00b-intro', 0, 16.0, '', 'intro', 0.4),
    ('02-scam-message', 0, 17.0, 'A fake bank text · Gemini Nano decided on the computer, nothing was sent', '03', 0.4),
    ('13-offline', 7, 6.5, 'Internet cut off for the whole browser · Gemini Nano still pauses the scam email', '04', 0.4),
    ('03-ordinary-checkout', 8.5, 6.5, 'An ordinary checkout · a quick check, then no warning, even while a card number is typed', '05', 0.4),
    ('04-tech-support-call', 1.5, 5.5, 'Fake tech support · the phone link is paused before it dials', '06', 0.9),
    ('05-gift-card-code', 1.5, 5.0, 'Pay us in gift cards · the code box is paused', '07', 1.5),
    ('06-crypto-wallet', 1.5, 5.5, 'A crypto investment that cannot lose · the wallet box is paused', '08', 1.0),
    ('07-gift-card-cart', 0, 6.0, 'Gift cards at a real store · an $800 cart gets the five-minute hold', '09', 0.4),
    ('08-bank-transfer', 0, 6.5, 'Their own bank, a new payee · one question and a five-minute hold', '10', 0.4),
    ('09-family-answers', 0, 7.5, 'The family page · they answer the hold: keep it on hold for 30 minutes', '11', 1.5),
    ('09b-pause-updates', 0, 3.5, 'Back on their computer · the pause now says the family asked them to wait', '12', 0.4),
    ('10-call-check', 5, 18.5, 'Is this call a scam? · taps only, and a receipt of exactly what was sent', '13', 2.0),
    ('10b-results', 0, 14.1, 'Held-out test: scams never used while building Tripwire, and 39 real public websites', 'results', 0.4),
    ('11-hybrid', 0, 8.0, '', '14', 0.4),
    ('12-close', 0, 6.0, '', '15', 0.4),
]


def starts():
    """When each scene begins in the finished film (cross-fades overlap by FADE)."""
    t, out = 0.0, []
    for i, row in enumerate(PLAN):
        out.append(t)
        t += row[2] - FADE
    return out
