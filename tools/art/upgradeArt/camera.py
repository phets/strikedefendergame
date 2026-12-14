"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): poses and cameras, shared by the Blender
passes (blend.py) and the hand drawing (draw.py). From the art director's mock-up kit (hog7_poses.py, hog9_poses.py).

World: metres, Z up. A unit's lane or pattern lies along +Y from y = 0, the attack heads +Y.
The aircraft: nose +Y, right wing +X, top +Z in its own frame.

The picture is drawn the illustrator's way, two eyes in one orientation (make_two_eyes):
- the ground's eye ('gcam') looks across the run from three-quarter behind;
- the unit's eye ('cam') has the same view direction, up, lens and shift, but sits F times nearer on the ray to an
  anchor on the gun line, so the unit is drawn F times larger round that anchor while its heading and dive still
  follow the ground's perspective.
"""
import math

RES = (1200, 700)        # the drawing's pixels (about 1:1 with the wall sheet's illustration area)
LANE = 150.0
HALF = 12.0


def _rz(a):
    c, s = math.cos(a), math.sin(a); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]


def _rx(a):
    c, s = math.cos(a), math.sin(a); return [[1, 0, 0], [0, c, -s], [0, s, c]]


def _ry(a):
    c, s = math.cos(a), math.sin(a); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]


def _mm(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def plane_rot(P):
    """heading (deg, 0 = +Y, positive turns left), pitch (deg, nose up +), roll (deg, right wing down +)"""
    return _mm(_rz(math.radians(P['yaw'])), _mm(_rx(math.radians(P['pitch'])), _ry(math.radians(P['roll']))))


def plane_matrix(P):
    R = plane_rot(P); t = P['at']
    return [R[0] + [t[0]], R[1] + [t[1]], R[2] + [t[2]], [0, 0, 0, 1]]


def _norm(v):
    l = math.sqrt(sum(x * x for x in v)); return [x / l for x in v]


def _cross(a, b):
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]


def cam_axes(C):
    f = _norm([C['look'][i] - C['eye'][i] for i in range(3)])
    r = _norm(_cross(f, C.get('up', [0, 0, 1])))
    u = _cross(r, f)
    tilt = math.radians(C.get('tilt', 0.0))
    r2 = [r[i] * math.cos(tilt) + u[i] * math.sin(tilt) for i in range(3)]
    u2 = [u[i] * math.cos(tilt) - r[i] * math.sin(tilt) for i in range(3)]
    return f, r2, u2


def cam_matrix(C):
    f, r, u = cam_axes(C); e = C['eye']
    z = [-x for x in f]
    return [[r[0], u[0], z[0], e[0]], [r[1], u[1], z[1], e[1]], [r[2], u[2], z[2], e[2]], [0, 0, 0, 1]]


def project(C, lens, pts, res=RES):
    """world points -> pixel (x, y, depth), as Blender's camera (horizontal sensor fit, 36 mm)"""
    f, r, u = cam_axes(C); e = C['eye']; W, H = res
    k = lens / 36.0 * W
    out = []
    for p in pts:
        d = [p[i] - e[i] for i in range(3)]
        z = sum(d[i] * f[i] for i in range(3))
        x = sum(d[i] * r[i] for i in range(3)); y = sum(d[i] * u[i] for i in range(3))
        z = max(z, 1e-3)
        out.append((W / 2 + x / z * k + C.get('sx', 0) * W, H / 2 - y / z * k + C.get('sy', 0) * W, z))
    return out


def dive(pitch, alt, roll, eye, look, lens, sx=0.0, sy=0.0, yaw=0.0, muzzle=8.3):
    """an aircraft heading +Y in a dive of `pitch` at `alt`, placed so its gun line (nose, `muzzle` m ahead of its
    origin) meets the ground at the lane's start (0, 0, 0); seen from `eye`"""
    t = math.radians(-pitch)
    y0 = -alt / math.tan(t) - muzzle * math.cos(t)
    return dict(at=(0.0, y0, float(alt)), yaw=yaw, pitch=pitch, roll=roll, lens=lens, sun_cam=(-0.5, 0.7, -0.5),
                cam=dict(eye=[float(v) for v in eye], look=[float(v) for v in look], up=[0, 0, 1], tilt=0, sx=sx, sy=sy))


def make_two_eyes(az=66.0, el=36.0, dist=260.0, look_y=125.0, F=6.6, anchor_back=0.0, pitch=-36, alt=20, roll=15,
                  lens=30.0, sx=0.0, sy=0.0, gsx=0.0, hsx=0.0, hsy=0.0, follower=None):
    """the ground's eye swung to the run's side (az from behind the run, el above the ground, dist from a point
    look_y m down the lane), the unit drawn F times larger about an anchor anchor_back m back up its gun line.
    follower = (right, up, F): a following aircraft, moved on the picture right/up (m, in the ground eye's axes, at the
    same depth from the eye) and drawn at its own enlargement F"""
    a, e = math.radians(az), math.radians(el)
    look = [0.0, float(look_y), 0.0]
    eye = [dist * math.cos(e) * math.sin(a), look_y - dist * math.cos(e) * math.cos(a), dist * math.sin(e)]
    P = dive(pitch, alt, roll, eye, look, lens, sx, sy)
    t = math.radians(-pitch); fw = [0, math.cos(t), -math.sin(t)]
    A = [P['at'][i] - fw[i] * anchor_back for i in range(3)]
    if follower:
        f_, r_, u_ = cam_axes(P['cam'])
        P['at'] = tuple(P['at'][i] + r_[i] * follower[0] + u_[i] * follower[1] for i in range(3))
        A = list(P['at']); F = follower[2]
    G = dict(P['cam']); G['lens'] = lens; G['sx'] = G.get('sx', 0.0) + gsx
    P['gcam'] = G
    eh = [A[i] + (eye[i] - A[i]) / F for i in range(3)]
    d = [eh[i] - eye[i] for i in range(3)]
    P['cam'] = dict(P['cam']); P['cam']['eye'] = eh; P['cam']['look'] = [look[i] + d[i] for i in range(3)]
    P['cam']['sx'] = P['cam'].get('sx', 0.0) + hsx; P['cam']['sy'] = P['cam'].get('sy', 0.0) + hsy
    P['anchor'] = tuple(A)
    return P
