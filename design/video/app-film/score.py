"""Score and sound effects of the Solen app film: 16 bars at 125 BPM, 30.72 s, stereo 48 kHz.

Run with NumPy and SciPy: python score.py  (writes assets/mix.wav).
The synth voices start from the Atlas Motion example score; arrangement, chords, melody and cues are new.
"""
import wave
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt

fs, DUR, B = 48000, 30.72, .48
pi, s = np.pi, np.sin
r = np.random.default_rng(22341)
y = np.zeros((int(fs * DUR), 2))     # music
fx = np.zeros_like(y)                # effects
bus = y

tt = lambda d: np.arange(round(fs * d)) / fs
sat = lambda x: np.clip(x, 0, 1)
env = lambda x, a=.006, h=.065: sat(x / a) * sat((x[-1] - x) / h)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)

def nz(x, lo, hi):
    u = sosfilt(butter(2, [lo, hi], fs=fs, btype='band', output='sos'), r.normal(size=len(x)))
    return u / (u.std() + 1e-9)

def put(t, u, p=0., delay=0.):
    i = int(round(t * fs)); a = max(i, 0); b = min(len(bus), i + len(u))
    if b > a:
        bus[a:b] += u[a - i:b - i, None] * np.sqrt([1 - p, 1 + p])
    if delay:
        for j in range(1, 5):
            put(t + j * .18, u * delay ** j, .64 * (-1) ** j)

def kick(t, g=1.):
    x = tt(.48); ph = 2 * pi * (48 * x + 2.38 * (1 - np.exp(-x * 66)) + .4 * (1 - np.exp(-x * 331)))
    put(t, g * .62 * (np.tanh(1.28 * s(ph)) * np.exp(-9 * x) + nz(x, 1400, 7500) * .1 * np.exp(-220 * x)) * env(x, .00045, .09))

def clap(t, g=1.):
    x = tt(.218)
    for j in range(3):
        put(t + .009 * j, g * nz(x, 780 + j * 280, 6900) * np.exp(-x * (54 if j < 2 else 23)) * env(x, .0006, .09) * .068, (j - 1) * .65)
    put(t, g * .1 * s(2 * pi * (193 * x + .58 * (1 - np.exp(-x * 66)))) * np.exp(-23 * x) * env(x, .001))

def hat(t, g, p):
    x = tt(.09); put(t, g * .032 * nz(x, 6500, 14000) * np.exp(-52 * x) * env(x, .001, .015), p)

def bell(t, n, g=1., p=0., dk=4., echo=.3):
    x = tt(1.9); ph = 2 * pi * hz(n) * x
    u = s(ph + .42 * np.exp(-15 * x) * s(ph * 2.005)) + .086 * s(ph * 2.002) + .059 * s(ph * 3.996) * np.exp(-x * 4)
    put(t, g * .15 * u * np.exp(-dk * x) * env(x, .002, .21), p, echo)

def pad(t, notes, g, d, duck=True):
    x = tt(d)
    for j, n in enumerate(notes):
        for lr in (-1, 1):
            ph = 2 * pi * hz(n + lr * .052 + r.uniform(-.015, .015)) * x + .11 * s(x * 14 + j) + r.random() * 3
            u = s(ph) + .31 * s(2 * ph) + .22 * s(3 * ph) + .055 * s(5 * ph)
            side = 1 - .5 * np.exp(-((x + t) % (B * 2)) * 9) if duck else 1
            put(t, .043 * g * env(x, .21, .52) * u * side, lr * .76)

def key(t, n, g, d=.45, p=.1):
    x = tt(d); a = x * 2 * pi * hz(n)
    u = s(a + 1.15 * np.exp(-x * 14) * s(a * 2.001)) + .18 * s(a * 2.01) + .115 * s(a * 3.008)
    put(t, g * u * np.exp(-x * 4.88) * env(x, .0015, .083) * .093, p, .16)

def pluck(t, n, d, g):
    x = tt(d); a = 2 * pi * (x * hz(n) + .32 * (1 - np.exp(-65 * x)))
    u = s(a + .62 * s(2 * a) * np.exp(-21 * x)) + .283 * s(2 * a) + .116 * s(a * 3) + .19 * s(4 * a) * np.exp(-5 * x)
    put(t, g * np.tanh(u * 1.24) * .29 * env(x, .009, .057))

def chord(t, notes, g, d):
    for j, n in enumerate(notes):
        key(t + .007 * j, n, g, d, .54 * np.cos(j * 2.5))

def swish(t, d, g, base=350):
    x = tt(d); u = x / d
    for lr in (-1, 1):
        z = nz(x, base, base * 3) * .75 + nz(x, base * 3, base * 7) * .25
        put(t - .72 * d + .021 * lr, z * g * .15 * (1 + .19 * s(27 * x + .9 * lr)) * np.exp(-abs(u - .72) * 8.2) * env(x, .09, .19), .7 * lr)

def tap(t, g, n=1100, p=.04):
    x = tt(.075)
    put(t, g * (.15 * nz(x, 2100, 11500) * np.exp(-x * 280) + .27 * s(2 * pi * n * x) * np.exp(-x * 134) + .14 * s(2 * pi * n * .418 * x) * np.exp(-x * 70)) * env(x, .00037, .012), p)

def blip(t, g, n, p=0.):
    x = tt(.126); ph = 2 * pi * hz(n) * (x + .018 * (1 - np.exp(-68 * x)))
    put(t, .184 * g * (s(ph) + .22 * s(2 * ph)) * env(x, .002, .047) * np.exp(-x * 19), p, .18)

def click(t, g):
    x = tt(.14); put(t, g * nz(x, 250, 2180) * .155 * np.exp(-x * 122) * env(x, .001)); tap(t + .003, g * .77, 1130); tap(t + .032, g * .62, 722)

def riser(t, d, g):
    x = tt(d); q = x / d
    ph = 2 * pi * np.cumsum(180 * 2 ** (q * 2.3)) / fs
    put(t, g * (.05 * s(ph) + .03 * s(ph * 1.5) + .05 * nz(x, 1800, 9000) * q) * q ** 1.7 * env(x, .05, .03))

def boom(t, g):
    x = tt(1.5); put(t, g * .5 * np.tanh(1.5 * s(2 * pi * (38 * x + 3.2 * (1 - np.exp(-x * 24))))) * np.exp(-3.1 * x) * env(x, .001, .4))
    put(t, g * .09 * nz(x, 300, 5000) * np.exp(-6 * x) * env(x, .001, .4))

# ---------- music. F major: F, Dm, Bb, C
F, D, Bb, C = (41, [57, 60, 64, 67]), (38, [53, 57, 60, 64]), (34, [53, 57, 60, 65]), (36, [52, 55, 60, 62])
BARS = [F, D, Bb, C, F, D, Bb, C, D, Bb, C, F, D, Bb, None, None]
bar = 4 * B

def groove(t, root, full=True):
    for a, st, d, g in [(0, 0, .30, .95), (.36, 12, .14, .55), (.72, 7, .2, .6), (.96, 0, .25, .9), (1.32, 10 if root != 41 else 9, .2, .55), (1.68, 12, .16, .55)]:
        if full or a in (0, .96):
            pluck(t + a, root + st, d, g)

for i, b in enumerate(BARS):
    if b is None:
        continue
    t, (root, notes) = i * bar, b
    if i < 2:                                  # opening: chords breathe
        pad(max(0, t - .1), notes, .62, 2.1); chord(t, notes, .8, .8); groove(t, root, i == 1)
    elif i == 8:                               # the launch: everything stops but the pad
        pad(t - .1, notes, .75, 2.2, False); pluck(t, root, 1.1, .75)
    elif i in (9, 10):                         # the proof builds up
        pad(t - .12, notes, .55, 2.06); [pluck(t + j * B / 2, root + (12 if j % 2 else 0), .16, .62 + .02 * j) for j in range(8)]
        [chord(t + j * B, notes, .3 + .06 * j + .12 * (i - 9), .3) for j in range(4)]
    else:
        pad(t - .12, notes, .5, 2.06); groove(t, root)
        chord(t, notes, .82, .67); chord(t + .72, notes, .58, .25); chord(t + 1.32, notes, .56, .44)

for i in range(16):
    t = i * bar
    if i == 0: kick(0, .9)
    elif i == 1: [kick(t + a * B, .8) for a in (0, 2)]
    elif i in (9, 10): [kick(t + a * B, .72 + .05 * a) for a in range(4)]
    elif i in (8, 14, 15): pass
    else:
        [kick(t + a * B, .85) for a in (0, 1, 2, 3)]; kick(t + 3.5 * B, .4) if i % 2 else None
        [clap(t + a * B, .95) for a in (1, 3)]
for j in range(12):                            # roll into the winner
    clap(21.12 - B * 1.5 + j * B / 8, .18 + .05 * j)
for i in range(int(DUR / .12)):
    t = i * .12
    if t < 1.92 or 15.3 < t < 17.28 or t > 26.8:
        continue
    q = .6 if 17.28 <= t < 21.1 else 1.
    hat(t + .012 * (i % 2), q * (1.1 if i % 4 == 2 else .5 if i % 4 == 0 else .3), .38 * np.cos(3 * t))

MEL = [(.0, 72), (.96, 76), (1.44, 79), (1.92, 77), (2.64, 76), (3.36, 72),
       (3.84, 74), (4.32, 77), (4.8, 81), (5.52, 79), (6.72, 76), (7.2, 74),
       (7.68, 72), (8.16, 76), (8.88, 79), (9.6, 77), (10.08, 76), (10.56, 72), (11.52, 74), (12.0, 77), (12.72, 81), (13.44, 84), (13.92, 79), (14.4, 76),
       (21.12, 84), (21.36, 81), (21.6, 79), (22.08, 84), (22.56, 88), (23.04, 86), (23.52, 81), (24.0, 77), (24.48, 81),
       (24.96, 82), (25.2, 86), (25.44, 89), (25.92, 86), (26.16, 82), (26.4, 77)]
for t, n in MEL:
    key(t, n, 1.05, .5, .29 * s(t * 7)); bell(t, n - 12, .42, -.24, 5.4, .2)
# ending: Bb, C, then home on F with the web address
pad(26.7, Bb[1], .8, 1.35, False); pluck(26.88, 34, .8, .8); chord(26.88, Bb[1], .9, .9); boom(26.88, .55)
pad(27.74, C[1], .8, 1.3, False); pluck(27.84, 36, .75, .75); chord(27.84, C[1], .8, .8)
pad(28.7, [53, 57, 60, 67], 1.05, 2.0, False); pluck(28.8, 41, 1.3, .85); chord(28.8, [57, 60, 65, 69, 72], .95, 1.2); kick(28.8, .7)
for j, n in enumerate([72, 77, 79, 84, 89]):
    bell(28.8 + j * .09, n, .62, .13 * np.cos(j), 2.9, .2)

# ---------- effects, on the picture
bus = fx
boom(0, .5); swish(.55, .95, .85, 232)
for j in range(12): tap(.4 + j * .028, .12, 900 + 60 * j, .5 * s(j))
for j in range(13): tap(.76 + j * .028, .12, 1000 + 50 * j, .5 * s(j))
swish(1.12, .4, .7, 717); [tap(1.0 + .03 * j, .2, 1350 + 186 * j, .5 * s(j)) for j in range(5)]
swish(1.72, .34, .5, 1610); swish(1.95, .28, .4, 1610)
swish(3.5, .9, .8, 262); swish(4.02, .55, .5, 433)
for i in range(4): blip(4.38 + .24 * i, .55, [65, 69, 72, 77][i], -.3 + .2 * i)
blip(6.24, 1.0, 58, .1); blip(6.36, .8, 57, -.1); swish(6.5, .5, .35, 300)     # the leak: two low notes
for j in range(18): tap(6.42 + j * .125 + r.uniform(0, .05), .07 + .05 * r.random(), 520 - 9 * j, r.uniform(-.8, -.1))
swish(7.05, .4, .5, 700); blip(7.05, .7, 76, .2); swish(8.1, .7, .4, 400)
click(8.64, 1.1); blip(8.68, .7, 81, .4); blip(8.74, .65, 86, .3)
swish(9.45, .75, .8, 262); swish(9.8, .5, .5, 600)
for i in range(3): blip(10.1 + .36 * i, .5, [69, 72, 77][i], .4)
swish(11.6, .4, .6, 900); bell(11.54, 81, .7, -.2, 5); bell(11.62, 88, .5, .1, 5)    # the button grows
for i in range(3): tap(12.5 + .48 * i, .5, 1200 + 200 * i, .4); bell(12.56 + .48 * i, [77, 81, 84][i], .5, .4, 5.5, .15)
swish(14.75, .8, .4, 400); click(15.36, 1.4); boom(15.4, .75); swish(15.72, .8, 1.0, 259)
for j, n in enumerate([77, 84, 89]): bell(16.12 + j * .09, n, .95, .18 * j, 3.6, .2)       # the check
swish(17.4, 1.2, .9, 222)
N = 150
for j in range(N):                             # visitors arrive, faster and brighter
    q = j / (N - 1); t = 17.52 + 3.54 * (q ** .92)
    tap(t, .09 + .1 * q, 640 + 1150 * q, .8 * s(j * .84))
    if j % 13 == 0: blip(t, .26 + .1 * q, [65, 69, 72, 74, 77, 81, 84, 86, 89, 93, 96, 98][j // 13], .6 * np.cos(j))
riser(18.9, 2.2, 1.)
boom(21.12, .85); [bell(21.14 + j * .06, n, .9, .2 * s(j * 2), 3.2, .22) for j, n in enumerate([77, 81, 84, 89])]
click(21.26, .6)
swish(22.5, .95, .85, 300); [tap(22.1 + .012 * j, .1, 900 + 14 * j, .9 * np.cos(j * .5)) for j in range(66)]
swish(23.35, 1.0, .85, 420); [bell(23.62 + j * .07, n, .5, .3 * s(j * 3), 4, .2) for j, n in enumerate([81, 86, 88, 93])]
riser(24.2, .76, .7); boom(24.96, 1.0); swish(25.12, .7, 1.05, 237)
for j in range(46): tap(25.1 + r.uniform(0, .75), r.uniform(.04, .2), r.uniform(987, 4251), r.uniform(-1, 1))
swish(27.3, .95, 1.0, 304)
for j in range(4): tap(27.6 + .085 * j, .5, 700 + 160 * j, -.3 + .2 * j); swish(27.72 + .085 * j, .24, .3, 1200)
click(28.82, .5)

x = tt(DUR)[:len(y)]
mix = (y * .92 + fx * 1.3) * env(x, .003, .7)[:, None]
out = Path(__file__).resolve().parent / 'assets' / 'mix.wav'
with wave.open(str(out), 'wb') as f:
    f.setparams((2, 2, fs, 0, 'NONE', ''))
    f.writeframes((30200 * np.tanh(1.25 * mix)).astype('<i2').tobytes())
print(out, 'peak', round(float(abs(mix).max()), 2), 'rms', round(float(mix.std()), 3))
