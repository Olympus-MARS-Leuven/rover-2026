"""Decision logic of follow_marker.py. No ROS in here, so it can be unit-tested.

Same steering idea as first follow_marker.py:
    turn towards the marker (turn = -k_turn * angle, ROS: + = left),
    drive only when the marker is within `facing_angle` of the image centre,
    slow down near the marker, stop at `stop_at`.
Added for Gazebo and the brief (section 6):
    - states SEARCH / TURN / APPROACH / HOLD / LOST / GAVE_UP / NO_IMAGES
    - a marker missing for one frame does not make the rover spin:
      it is "lost" only after `target_timeout`, then the rover stops for
      `lost_pause`, and only then searches
    - searching stops after `search_timeout`
    - no camera images for `image_timeout` -> zero
      (Gazebo's VelocityControl keeps the LAST command forever otherwise)
    - HOLD has a small band so the rover does not creep back and forth
    - drive_while_turning=False: turn OR drive, never both (like
      goto_controller, for a real bridge that cannot do both at once)

Units as in the brief (section 4): metres, seconds, radians, m/s, rad/s.
All times are seconds from the node clock (sim time in Gazebo).
"""
from dataclasses import dataclass
import math

import cv2
import numpy as np


@dataclass
class Params:
    stop_at: float = 1.0             # m, stop this far from the marker (brief: target_distance)
    hold_band: float = 0.05          # m, stay stopped until the marker is this much further away
    facing_angle: float = 0.175      # rad (10 deg), only drive when the marker is this close to the centre
    k_turn: float = 1.5              # (rad/s)/rad, turn = -k_turn * angle
    max_turn: float = 0.6            # rad/s
    k_forward: float = 0.4           # 1/s, forward = k_forward * (distance - stop_at) + min_forward
    min_forward: float = 0.05        # m/s
    max_forward: float = 0.25        # m/s (brief: max_linear 0.25)
    drive_while_turning: bool = True
    search_turn: float = 0.4         # rad/s, + = turn left while searching
    search_timeout: float = 20.0     # s, then give up (0.4 rad/s x 20 s = 1.3 turns)
    target_timeout: float = 0.5      # s, marker unseen this long = lost
    lost_pause: float = 1.0          # s, stand still after losing it, before searching
    image_timeout: float = 0.5       # s, no image this long = camera dead -> stop


@dataclass
class Target:
    distance: float      # m
    angle: float         # rad, + = RIGHT of the image centre (camera convention)
    marker_id: int


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


class FollowLogic:
    def __init__(self, params=None):
        self.p = params or Params()
        self.state = "NO_IMAGES"
        self.last_image_t = None
        self.last_seen_t = None
        self.target = None
        self.search_start = None

    def on_image(self, t, target):
        """Call for every processed image. target: Target, or None if not seen."""
        self.last_image_t = t
        if target is not None:
            self.last_seen_t = t
            self.target = target

    def command(self, t):
        """Call at a fixed rate. Returns (forward m/s, turn rad/s, status text)."""
        p = self.p
        if self.last_image_t is None or t - self.last_image_t > p.image_timeout:
            self.state, self.search_start = "NO_IMAGES", None
            return 0.0, 0.0, "no camera images: stopped"

        if self.last_seen_t is not None and t - self.last_seen_t <= p.target_timeout:
            self.search_start = None
            return self._follow(self.target)

        if self.last_seen_t is not None and t - self.last_seen_t <= p.target_timeout + p.lost_pause:
            self.state = "LOST"
            return 0.0, 0.0, f"lost id {self.target.marker_id}: waiting"

        if self.search_start is None:
            self.search_start = t
        if t - self.search_start > p.search_timeout:
            self.state = "GAVE_UP"
            return 0.0, 0.0, f"no marker found in {p.search_timeout:.0f} s: stopped"
        self.state = "SEARCH"
        return 0.0, p.search_turn, "searching"

    def _follow(self, tg):
        p = self.p
        stop = p.stop_at + (p.hold_band if self.state == "HOLD" else 0.0)
        if tg.distance <= stop:
            self.state = "HOLD"
            return 0.0, 0.0, f"arrived at id {tg.marker_id}: {tg.distance:.2f} m"

        turn = clamp(-p.k_turn * tg.angle, -p.max_turn, p.max_turn)   # right of centre -> turn right (-)
        if abs(tg.angle) < p.facing_angle:
            self.state = "APPROACH"
            forward = clamp(p.k_forward * (tg.distance - p.stop_at) + p.min_forward,
                            0.0, p.max_forward)
            if not p.drive_while_turning:
                turn = 0.0
            return forward, turn, f"driving to id {tg.marker_id}: {tg.distance:.2f} m"
        self.state = "TURN"
        return 0.0, turn, f"turning to id {tg.marker_id}: {math.degrees(tg.angle):+.0f} deg"


def image_to_bgr(msg):
    """sensor_msgs/Image -> BGR numpy array, without cv_bridge.

    Gazebo sends rgb8, many webcams bgr8. Rows can be padded (msg.step is
    the real row length in bytes), so never reshape msg.data directly.
    """
    channels = {"rgb8": 3, "bgr8": 3, "rgba8": 4, "bgra8": 4, "mono8": 1}.get(msg.encoding)
    if channels is None:
        raise ValueError(f"unsupported image encoding {msg.encoding!r}")
    rows = np.frombuffer(bytes(msg.data), np.uint8).reshape(msg.height, msg.step)
    img = rows[:, :msg.width * channels].reshape(msg.height, msg.width, channels)
    conversion = {"rgb8": cv2.COLOR_RGB2BGR, "rgba8": cv2.COLOR_RGBA2BGR,
                  "bgra8": cv2.COLOR_BGRA2BGR, "mono8": cv2.COLOR_GRAY2BGR}.get(msg.encoding)
    return cv2.cvtColor(img, conversion) if conversion is not None else img.copy()


def distance_from_vertical_edges(corners, focal, marker_m):
    """Distance to the marker (m) from its two VERTICAL edges only.

    ERC boxes only turn about the vertical axis: that shortens the marker's
    horizontal edges in the image, but not its vertical ones. Averaging all 4
    sides (ArucoProcessor.distance_cm) reads up to ~20 % too far on a turned
    face; the vertical edges stay within ~4 %. Assumes the camera is not
    rolled and only slightly tilted (tilt t makes it read ~1/cos(t) too far).
    corners: 4x2, OpenCV order (top-left, top-right, bottom-right, bottom-left).
    """
    c = np.asarray(corners, dtype=float).reshape(4, 2)
    vertical_px = (np.linalg.norm(c[1] - c[2]) + np.linalg.norm(c[3] - c[0])) / 2.0
    return focal * marker_m / vertical_px
