"""The rider, as smooth distance-field shapes turned into meshes.

A stylised character: big head and helmet, limbs drawn as single flowing curves
with no visible joints. Bike frame of reference, metres: X forward, Y left,
Z up, origin on the ground under the bottom bracket. Legs and hair exist in
PHASES pedalling positions; the rest is static.
"""
import math, os, pickle, sys
import numpy as np
from numba import njit, prange
from skimage.measure import marching_cubes

PHASES = 20                             # set per rider by build(): frames in one pedal turn
TAU = 2 * math.pi
V = lambda *a: np.array(a, float)
BB, CRANK = V(0, 0, .270), .1725
HIP = V(-.170, 0, 1.050)
SPINE0 = V(.8347, 0, .5507)             # hip to collar, hands on the hoods
DROP_LEAN = math.radians(9.5)


def set_pose(low=0.0, left=0.0, right=0.0):
    """low: 0 upright on the hoods … 1 back flat. left / right: where each hand
    is on its own way from the hood (0) to the drops (1)."""
    global WAIST, BACK, UPPER, NECK, HEAD, SPINE, SHOULDER, HAND, HC
    a = DROP_LEAN * low
    def turn(p): return HIP + V(p[0] * math.cos(a) + p[1] * math.sin(a), 0, p[1] * math.cos(a) - p[0] * math.sin(a))
    n = V(-SPINE0[2], 0, SPINE0[0])
    def on(along, up): p = SPINE0 * along + n * up; return turn((p[0], p[2]))
    WAIST, BACK, UPPER, NECK = on(.17, .018), on(.33, .020), on(.445, .002), on(.5175, 0)
    SPINE = (NECK - HIP) / np.linalg.norm(NECK - HIP)
    SHOULDER = on(.4440, -.010) + V(0, .152, 0)
    HEAD = NECK + V(.110 + .012 * low, 0, .147 - .022 * low)
    HC = HEAD + V(-.012, 0, .034)
    HAND = {1: left, -1: right}


@njit(parallel=True, fastmath=True, cache=True)
def _chain(P, A, R, out):
    """Union of tapered capsules along a polyline, radius interpolated."""
    for i in prange(P.shape[0]):
        best = 1e9
        for k in range(A.shape[0] - 1):
            ax, ay, az = A[k, 0], A[k, 1], A[k, 2]
            bx, by, bz = A[k + 1, 0] - ax, A[k + 1, 1] - ay, A[k + 1, 2] - az
            px, py, pz = P[i, 0] - ax, P[i, 1] - ay, P[i, 2] - az
            t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-12)
            t = 0. if t < 0. else (1. if t > 1. else t)
            d = math.sqrt((px - t * bx) ** 2 + (py - t * by) ** 2 + (pz - t * bz) ** 2) - (R[k] + t * (R[k + 1] - R[k]))
            if d < best: best = d
        out[i] = best


def spline(ctrl, vals, n=10):
    """Catmull-Rom through points and radii together."""
    c = np.column_stack([np.array(ctrl, float), np.array(vals, float)])
    c = np.vstack([2 * c[0] - c[1], c, 2 * c[-1] - c[-2]])
    out = []
    for i in range(1, len(c) - 2):
        a, b, d, e = c[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=i == len(c) - 3):
            out.append(.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t ** 2 + (3 * b - a - 3 * d + e) * t ** 3))
    out = np.array(out)
    return out[:, :3], np.maximum(out[:, 3], .0015)


def chain(P, ctrl, radii, n=10, sy=1.0, smooth=True):
    A, R = spline(ctrl, radii, n) if smooth else (np.array(ctrl, float), np.array(radii, float))
    Q = P.reshape(-1, 3).astype(np.float32)
    A = A.astype(np.float32).copy()
    if sy != 1.0:
        Q = Q.copy(); Q[:, 1] /= sy; A[:, 1] /= sy
    out = np.empty(len(Q), np.float32)
    _chain(Q, A, R.astype(np.float32), out)
    return out.reshape(P.shape[:-1])


def smin(a, b, k):
    h = np.clip(.5 + .5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k): return -smin(-a, -b, k)


def ell(P, c, r, pitch=0.0):
    Q = P - np.asarray(c, np.float32)
    cs, sn = math.cos(pitch), math.sin(pitch)
    x, z = Q[..., 0] * cs + Q[..., 2] * sn, -Q[..., 0] * sn + Q[..., 2] * cs
    k = np.sqrt((x / r[0]) ** 2 + (Q[..., 1] / r[1]) ** 2 + (z / r[2]) ** 2) + 1e-6
    g = np.sqrt((x / r[0] ** 2) ** 2 + (Q[..., 1] / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2) + 1e-6
    return (k * (k - 1) / g).astype(np.float32)


def plane(P, p, n):
    n = np.asarray(n, float); n = n / np.linalg.norm(n)
    return ((P - p) @ n).astype(np.float32)


def mesh(fn, lo, hi, h=.005):
    """Surface with normals taken from the field itself, so nothing facets."""
    ax = [np.arange(l, u + h, h, dtype=np.float32) for l, u in zip(lo, hi)]
    P = np.stack(np.meshgrid(*ax, indexing="ij"), -1)
    d = fn(P)
    v, f, _, _ = marching_cubes(d, 0.0, spacing=(h, h, h))
    g = np.stack(np.gradient(d, h), -1)
    q = v / h; i = np.minimum(q.astype(int), np.array(d.shape) - 2); t = q - i
    n = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = np.abs(1 - a - t[:, 0]) * np.abs(1 - b - t[:, 1]) * np.abs(1 - c - t[:, 2])
                n = n + w[:, None] * g[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    return (v + np.asarray(lo)).astype(np.float32), f.astype(np.int32), n.astype(np.float32)


def ik(a, c, l1, l2, bend):
    d = c - a; L = np.linalg.norm(d); u = d / L; L = min(L, (l1 + l2) * .999)
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L); y = math.sqrt(max(l1 * l1 - x * x, 0))
    n = V(*bend) - (V(*bend) @ u) * u
    return a + u * x + n / np.linalg.norm(n) * y


def bent(a, j, b, soft=.32):
    """a → b through joint j, the joint rounded off into a curve."""
    p, q = j + (a - j) * soft, j + (b - j) * soft
    return [a, (a + p) / 2, p, (p + 2 * j + q) / 4, q, (q + b) / 2, b]


# ── Upper body ──────────────────────────────────────────────────────────────
# Hand shapes, left side. Each is a list of points that both grips share, so a
# hand on its way from one to the other passes through a sensible open shape.
HOOD_GRIP = dict(
    wrist=(.532, .200, .945), palm=((.522, .200, .950), (.566, .204, .932), (.600, .208, .920)), flat=(0, .014, 0),
    fingers=[((.618 - .019 * i, .222, .919 - .002 * i), (.630 - .019 * i, .240, .901), (.633 - .019 * i, .240, .876), (.628 - .019 * i, .225, .858)) for i in range(4)],
    thumb=((.570, .186, .927), (.600, .173, .911), (.622, .179, .890)))
DROP_GRIP = dict(
    wrist=(.500, .207, .805), palm=((.490, .207, .809), (.530, .214, .797), (.557, .219, .787)), flat=(0, .004, .014),
    fingers=[tuple((x + dx, y + dy, z) for dx, dy in ((-.024, .019), (.004, .030), (.028, .008), (.019, -.019))) for x, y, z in ((.590, .211, .814), (.586, .212, .794), (.576, .214, .774), (.561, .215, .757))],
    thumb=((.532, .197, .803), (.560, .184, .797), (.584, .189, .783)))


def grip(s, key):
    """Points of one hand; mid-way it lifts off and swings round the outside of the bar."""
    h = HAND[s]; a, b = np.array(HOOD_GRIP[key], float), np.array(DROP_GRIP[key], float)
    p = a + (b - a) * h
    if key != "flat": p = p + V(.012, .042, .026) * math.sin(math.pi * h)
    return p * V(1, s, 1)


def arm_path(s):
    S, W = SHOULDER * V(1, s, 1), grip(s, "wrist")
    E = ik(S, W, .285, .265, (-.45, .16 * s, -.62))
    return bent(S, E, W, .20)


ARM_R = [.058, .053, .046, .041, .043, .039, .028]


def torso(P, puff=0.0):
    """A broad, flat back: a slim core, the lats either side of it, a shoulder
    girdle across the top and the trapezius up to the neck."""
    d = chain(P, [HIP, WAIST, BACK, UPPER, NECK - SPINE * .01], [.088, .086, .088, .071, .054], sy=1.26)
    for s in (1, -1):
        Y = V(0, s, 0); S = SHOULDER * V(1, s, 1)
        d = smin(d, chain(P, [HIP + SPINE * .02 + Y * .058, WAIST + Y * .064, BACK + Y * .076, UPPER + Y * .104], [.071, .070, .073, .064]), .045)
        d = smin(d, chain(P, [UPPER, (UPPER + S) / 2 + (NECK - UPPER) * .10, S], [.070, .063, .052]), .040)
        d = smin(d, chain(P, [NECK + V(.018, .006 * s, .036), (NECK + S) / 2 + V(-.004, 0, .020), S + V(-.006, -.010 * s, .002)], [.040, .036, .044]), .045)
        d = smin(d, chain(P, arm_path(s), ARM_R), .040)
    return d - puff


def jersey(P):
    d = torso(P, .006)
    d = smax(d, -plane(P, HIP + SPINE * .062, SPINE), .012)
    d = smax(d, plane(P, NECK + V(.0, 0, .018), (.55, 0, .83)), .012)
    for s in (1, -1):                                   # sleeves end above the elbow
        a = arm_path(s); cut = a[1] + (a[2] - a[1]) * .85
        d = np.where(P[..., 1] * s > .10, smax(d, plane(P, cut, a[2] - a[1]), .010), d)
    return d


def suit_top(P):
    d = torso(P, .004)
    d = smax(d, -plane(P, HIP - SPINE * .02, SPINE), .012)
    d = smax(d, plane(P, NECK + V(.0, 0, .018), (.55, 0, .83)), .012)
    for s in (1, -1):
        a = arm_path(s)
        d = np.where(P[..., 1] * s > .10, smax(d, plane(P, a[5] + (a[6] - a[5]) * .3, a[6] - a[5]), .010), d)
    return d


def neck(P):
    return chain(P, [NECK - SPINE * .05, NECK + V(.040, 0, .045), HEAD - V(.005, 0, .030)], [.060, .052, .058])


def skin_top(P):
    return np.minimum(smin(chain(P, arm_path(1), ARM_R), chain(P, arm_path(-1), ARM_R), .001), neck(P))


def pivot():
    """The point the head turns about: the top of the neck."""
    return NECK + V(.045, 0, .060)


def face(P):
    d = smin(ell(P, HEAD, (.102, .090, .112), .15), ell(P, HEAD + V(.040, 0, -.055), (.062, .056, .055), .3), .05)
    d = smin(d, chain(P, [HEAD - V(.015, 0, .075), HEAD], [.053, .058], smooth=False), .03)
    d = smin(d, ell(P, HEAD + V(.108, 0, -.022), (.020, .013, .018)), .018)
    for s in (1, -1):
        d = smin(d, ell(P, HEAD + V(-.010, .092 * s, -.030), (.022, .012, .030), -.2), .010)
    return d


def gloves(P):
    d = np.full(P.shape[:-1], 9., np.float32)
    for s in (1, -1):
        W, pm, fl, E = grip(s, "wrist"), grip(s, "palm"), grip(s, "flat"), arm_path(s)[3]
        g = chain(P, [W + (E - W) / np.linalg.norm(E - W) * .035, W], [.0315, .0305], smooth=False)
        for q in (1, -1): g = smin(g, chain(P, pm + fl * q, [.0195, .0205, .0185]), .012)
        for f in grip(s, "fingers"): g = smin(g, chain(P, f, [.0125, .0118, .0108, .0092]), .006)
        g = smin(g, chain(P, grip(s, "thumb"), [.0145, .0125, .0100]), .010)
        d = np.minimum(d, g)
    return d


HP = .14                                # helmet pitch
set_pose()


def helmet_body(P, aero, grow=0.0):
    d = ell(P, HC, (.160, .124, .124), HP)
    if aero:
        d = smin(d, chain(P, [HC + V(-.06, 0, .035), HC + V(-.16, 0, .010), HC + V(-.255, 0, -.035)], [.080, .056, .020], sy=1.1), .07)
    else:
        d = smin(d, ell(P, HC + V(-.075, 0, .008), (.105, .096, .088), HP), .05)
    return d - grow


def helmet(aero):
    def fn(P):
        d = helmet_body(P, aero)
        d = smax(d, -helmet_body(P, aero, -.020), .004)
        x = P[..., 0] - HC[0]
        rim = P[..., 2] - (HC[2] - .030 - .13 * x + .30 * np.clip(x - .06, 0, 1))
        d = smax(d, -rim.astype(np.float32), .012)
        if aero:
            slots = [((.120, 0, .052), (.055, 0, .118), .013)]
            slots += [((.105, .045 * s, .052), (.040, .052 * s, .106), .0105) for s in (1, -1)]
        else:
            slots = [((.112, .0, .070), (-.150, .0, .072), .0130)]
            slots += [((.095, .044 * s, .075), (-.135, .038 * s, .060), .0125) for s in (1, -1)]
            slots += [((.060, .088 * s, .055), (-.110, .070 * s, .030), .0115) for s in (1, -1)]
        for a, b, r in slots:
            m = (V(*a) + V(*b)) / 2 + V(0, 0, 0 if aero else .038)
            m[1] *= 1.06
            d = smax(d, -chain(P, [HC + V(*a), HC + m, HC + V(*b)], [r * .7, r * 1.25, r * .7]), .007)
        return d
    return fn


def liner(aero):
    return lambda P: smax(helmet_body(P, aero, -.017), -(P[..., 2] - HC[2] + .012).astype(np.float32), .01)


def visor(P):
    d = ell(P, HEAD + V(.012, 0, -.004), (.112, .106, .060), .10)
    d = smax(d, -ell(P, HEAD + V(-.004, 0, -.004), (.108, .098, .30), .10), .003)
    d = smax(d, (HEAD[0] + .010 - P[..., 0]).astype(np.float32), .008)
    return smax(d, np.abs(P[..., 2] - HEAD[2] + .006 + .1 * (P[..., 0] - HEAD[0])).astype(np.float32) - .030, .010)


def hair_cap(P):
    d = ell(P, HEAD + V(-.018, 0, -.010), (.106, .099, .104), .2)
    d = smax(d, (P[..., 0] - HEAD[0] - .030 - .4 * (P[..., 2] - HEAD[2])).astype(np.float32), .02)
    return smax(d, -(P[..., 2] - HEAD[2] + .085).astype(np.float32), .03)


def ponytail(ph):
    """Flies back in the wind; a wave runs down it once per pedal turn."""
    w = TAU * ph / PHASES
    pts = [HEAD + V(-.095, 0, -.040)]
    for i, (dx, dz) in enumerate(((-.150, -.030), (-.225, -.040), (-.300, -.075), (-.375, -.095), (-.440, -.130)), 1):
        k = i / 5
        pts.append(HEAD + V(dx, .042 * k * math.sin(w - 2.6 * k) + .015 * k, dz + .022 * k * math.cos(w - 2.6 * k + .8)))
    return lambda P: smin(chain(P, pts, [.022, .036, .044, .038, .024, .003]), chain(P, [p + V(-.01, .016 * j, -.014 * j) for j, p in enumerate(pts)], [.012, .022, .026, .022, .013, .002]), .012)


def hair_tie(P):
    return chain(P, [HEAD + V(-.108, 0, -.036), HEAD + V(-.128, 0, -.034)], [.027, .027], smooth=False)


# ── Legs ────────────────────────────────────────────────────────────────────
def leg(ph, s):
    """s = -1 is the right, drive-side leg; the left runs half a turn behind."""
    th = -TAU * ph / PHASES + (0 if s < 0 else math.pi)
    ped = BB + CRANK * V(math.cos(th), 0, math.sin(th)) + V(0, .126 * s, 0)
    tilt = .24 - .16 * math.cos(th)                     # ankling
    back, up = V(-math.cos(tilt), 0, math.sin(tilt)), V(math.sin(tilt), 0, math.cos(tilt))
    sole = ped + up * .022
    ank = sole + back * .112 + up * .092
    hip = HIP + V(0, .070 * s, -.002)
    knee = ik(hip, ank, .440, .435, (1, .04 * s, .25))
    return sole, back, up, ank, hip, knee


def leg_field(P, ph, s, puff=0.0, thigh=False):
    """Girths of a trained rider: thigh 57 cm, above the knee 42, knee 37, calf
    38, ankle 22. Thigh and shin are two tapered masses that meet at a definite knee:
    flat kneecap in front, a crease behind, calf high on the shin."""
    sole, back, up, A, H, K = leg(ph, s)
    t, u = (K - H) / np.linalg.norm(K - H), (A - K) / np.linalg.norm(A - K)
    front = t - u; front /= np.linalg.norm(front) + 1e-9
    fwd = np.cross(V(0, 1, 0), t); fwd = fwd if fwd[2] > 0 else -fwd            # upper side of the thigh
    d = chain(P, [H, H + (K - H) * .33, H + (K - H) * .68, H + (K - H) * .90, K - t * .010], [.077, .084, .0730, .0620, .0555])
    q = lambda k, up: H + (K - H) * k + fwd * up
    d = smin(d, chain(P, [q(.20, .012), q(.44, .015), q(.70, .015), q(.90, .012)], [.055, .071, .058, .043]), .040)
    if not thigh:                                       # the teardrop muscles just above the kneecap
        for side in (1, -1): d = smin(d, ell(P, q(.81, .010) + V(0, .020 * side, 0), (.056, .036, .044), math.atan2(t[2], t[0])), .030)
    if thigh: return d - puff                           # for the shorts: a bent shank would cross their hem
    r = np.cross(u, V(0, 1, 0)); r = r if r @ front < 0 else -r                 # back of the shin
    shin = chain(P, [K + u * .012, K + (A - K) * .30, K + (A - K) * .68, A], [.0515, .0455, .0360, .0330])
    # Calf: two full, oval heads side by side, the inner one larger and lower,
    # drawing in to the tendon.
    turn = math.atan2(u[2], u[0])
    for side, low, rad in ((-s, .134, (.096, .0440, .0470)), (s, .114, (.084, .0405, .0435))):
        shin = smin(shin, ell(P, K + u * low + r * .022 + V(0, .0215 * side, 0), rad, turn), .024)
    shin = smin(shin, chain(P, [K + u * .16 + r * .022, K + u * .27 + r * .013, A + r * .010], [.034, .026, .021]), .030)
    d = smin(d, shin, .014)
    cap = ell(P, K + front * .019, (.040, .038, .040))
    return smin(d, cap, .016) - puff


def bibs(ph):
    def fn(P):
        d = chain(P, [HIP + V(-.008, 0, -.002), HIP + (WAIST - HIP) * .75], [.083, .060], sy=1.18, smooth=False)     # tapers away under the jersey, which moves over it
        for s in (1, -1):
            _, _, _, A, H, K = leg(ph, s)
            t = leg_field(P, ph, s, .006, thigh=True)
            t = smax(t, plane(P, H + (K - H) * .72, K - H), .008)
            g = ell(P, H + V(-.008, -.010 * s, -.012), (.066, .062, .068))
            d = smin(d, smin(t, g, .04), .024)
        return d
    return fn


def skin_legs(ph):
    return lambda P: np.minimum(leg_field(P, ph, 1), leg_field(P, ph, -1))


def socks(ph):
    def fn(P):
        d = np.full(P.shape[:-1], 9., np.float32)
        for s in (1, -1):
            sole, back, up, A, H, K = leg(ph, s)
            t = smax(leg_field(P, ph, s, .005), -plane(P, K + (A - K) * .60, A - K), .008)
            d = np.minimum(d, smin(t, chain(P, [A, sole + back * .09 + up * .055], [.041, .038], smooth=False), .02))
        return d
    return fn


def shoe_field(P, ph, s):
    """Foot-shaped, in the shoe's own frame: x to the toe, z up from the sole."""
    o, b, u, A, _, _ = leg(ph, s)
    Q = P - o
    L = np.stack([-(Q @ b), Q[..., 1], Q @ u], -1).astype(np.float32)
    d = ell(L, (-.108, 0, .044), (.045, .036, .050))                            # heel
    d = smin(d, ell(L, (-.045, .002 * s, .042), (.080, .039, .040)), .030)      # instep
    d = smin(d, ell(L, (.030, .004 * s, .029), (.066, .050, .036)), .030)       # ball of the foot
    d = smin(d, ell(L, (.060, .000, .024), (.040, .043, .028)), .020)           # toes
    d = smin(d, chain(P, [o + b * .103 + u * .055, A + u * .012], [.040, .0385], smooth=False), .022)
    return d, L[..., 2], smax(d, plane(P, A + u * .010, u), .008)


def shoes(ph):
    def fn(P):
        d = np.full(P.shape[:-1], 9., np.float32)
        for s in (1, -1):
            _, z, body = shoe_field(P, ph, s)
            d = np.minimum(d, smax(body, .004 - z, .006))
        return d
    return fn


def soles(ph):
    def fn(P):
        d = np.full(P.shape[:-1], 9., np.float32)
        for s in (1, -1):
            f, z, _ = shoe_field(P, ph, s)
            d = np.minimum(d, smax(smax(f - .0025, z - .009, .003), -.007 - z, .003))
        return d
    return fn


AERO_FRAMES = 54


def aero(u):
    """Going down into the drops, u from 0 to 1: one hand moves and takes hold,
    then the other; the back follows. Played backwards on the way up."""
    def ramp(a, b): x = min(max((u - a) / (b - a), 0), 1); return x * x * (3 - 2 * x)
    set_pose(ramp(.12, 1.0), left=ramp(0, .40), right=ramp(.52, .94))


CADENCE = dict(suit=25, short=21, tail=21)      # frames per pedal turn: the skinsuit pushes a bigger gear


def build(kind, phases=None, h=.005, hl=.0055, aero_frames=AERO_FRAMES):
    """kind: 'tail' (ponytail), 'short' (short hair; comes with the aero
    sequence), 'suit' (skinsuit, aero helmet, in the drops throughout)."""
    global PHASES
    PHASES = CADENCE[kind]; suit = kind == "suit"
    base = V(.372, 0, 1.482)
    def upper(h, hand):
        return {
            "jersey": mesh(suit_top if suit else jersey, (-.34, -.34, .74), (.62, .34, 1.48), h),
            "skin_top": mesh(skin_top, (.02, -.34, .74), (.64, .34, 1.62), h),
            "gloves": mesh(gloves, (.42, -.32, .70), (.70, .32, 1.02), hand),
            "spine": SPINE.copy(), "head_at": HEAD.copy(),
        }
    set_pose(1, 1, 1) if suit else set_pose()
    top = [upper(h, .0034)]
    dh = HEAD - base
    def at(fn, lo, hi, h): return mesh(fn, V(*lo) + dh, V(*hi) + dh, h)
    head = {
        "face": at(face, (.24, -.13, 1.30), (.54, .13, 1.62), h * .8),
        "helmet": at(helmet(suit), (.02, -.16, 1.42), (.60, .16, 1.70), h * .55),
        "liner": at(liner(suit), (.06, -.15, 1.44), (.58, .15, 1.68), h),
        "visor": at(visor, (.34, -.13, 1.38), (.54, .13, 1.58), h * .6),
        "hair": at(hair_cap, (.20, -.14, 1.34), (.56, .14, 1.64), h * .8),
    }
    if kind == "tail": head["tie"] = at(hair_tie, (.18, -.06, 1.38), (.32, .06, 1.52), h * .6)
    pv = pivot(); legs = []
    for p in (range(PHASES) if phases is None else phases):
        d = {
            "bibs": mesh(bibs(p), (-.34, -.24, .58), (.44, .24, 1.32), hl),
            "skin_legs": mesh(skin_legs(p), (-.40, -.22, .10), (.46, .22, 1.18), hl),
            "socks": mesh(socks(p), (-.44, -.20, .08), (.32, .20, .86), hl),
            "shoes": mesh(shoes(p), (-.44, -.20, .03), (.40, .20, .80), .0044),
            "soles": mesh(soles(p), (-.44, -.20, .03), (.40, .20, .70), .0044),
        }
        if kind == "tail": d["ponytail"] = mesh(ponytail(p), (-.14, -.14, 1.22), (.34, .16, 1.54), h * .8)
        legs.append(d)
    if kind == "short":
        for k in range(1, aero_frames):
            aero(k / (aero_frames - 1)); top.append(upper(.0058, .0040))
        set_pose()
    return dict(kind=kind, top=top, head=head, pivot=pv, legs=legs, turn=PHASES)


if __name__ == "__main__":
    import time
    t = time.time(); kind = sys.argv[1]
    ph = None if len(sys.argv) < 3 else [int(x) for x in sys.argv[2].split(",")]
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"rider_{kind}.pkl")
    pickle.dump(build(kind, ph), open(out, "wb")); print(kind, round(time.time() - t, 1), "s")
