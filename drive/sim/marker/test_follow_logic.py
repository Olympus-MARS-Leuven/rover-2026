"""Unit tests for follow_logic.py and aruco_detector.py. No ROS, no Gazebo.

Run:  python3 -m pytest -q drive/sim/marker
"""
import math
import os
import sys
from types import SimpleNamespace

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aruco_detector import ArucoProcessor  # noqa: E402
from follow_logic import (FollowLogic, Params, Target, distance_from_vertical_edges,  # noqa: E402
                          image_to_bgr)


def seen(logic, t, distance, angle_deg, marker_id=51):
    logic.on_image(t, Target(distance, math.radians(angle_deg), marker_id))
    return logic.command(t + 0.01)


def test_zero_before_any_image():
    f, t, _ = FollowLogic().command(0.0)
    assert (f, t) == (0.0, 0.0)


def test_marker_right_turns_right():          # ROS: + angular.z = left, so right = negative
    L = FollowLogic()
    f, t, _ = seen(L, 0.0, 3.0, +20)
    assert f == 0.0 and t < 0 and L.state == "TURN"


def test_marker_left_turns_left():
    L = FollowLogic()
    f, t, _ = seen(L, 0.0, 3.0, -20)
    assert f == 0.0 and t > 0 and L.state == "TURN"


def test_centred_drives_forward_within_max_speed():
    L = FollowLogic()
    f, t, _ = seen(L, 0.0, 10.0, 0)
    assert L.state == "APPROACH" and 0 < f <= Params().max_forward


def test_stops_at_target_distance_and_holds():
    L = FollowLogic()
    f, t, _ = seen(L, 0.0, 0.99, 0)
    assert (f, t) == (0.0, 0.0) and L.state == "HOLD"
    f, t, _ = seen(L, 0.1, 1.03, 0)              # inside the hold band: stay stopped
    assert (f, t) == (0.0, 0.0) and L.state == "HOLD"


def test_one_missed_frame_does_not_spin():
    L = FollowLogic()
    seen(L, 0.0, 3.0, 0)
    L.on_image(0.1, None)                       # one frame without the marker
    f, t, _ = L.command(0.15)
    assert L.state == "APPROACH" and t == 0.0


def test_lost_then_pause_then_search_then_give_up():
    p = Params()
    L = FollowLogic(p)
    seen(L, 0.0, 3.0, 0)
    t = 0.0
    while t < p.target_timeout + p.lost_pause + p.search_timeout + 1.0:
        t += 0.05
        L.on_image(t, None)                     # images keep coming, marker never seen
        f, turn, _ = L.command(t)
        if t < p.target_timeout:
            assert L.state == "APPROACH"
        elif t < p.target_timeout + p.lost_pause - 0.05:
            assert L.state == "LOST" and (f, turn) == (0.0, 0.0)
    assert L.state == "GAVE_UP" and (f, turn) == (0.0, 0.0)


def test_images_stop_means_zero():
    L = FollowLogic()
    seen(L, 0.0, 3.0, 0)
    f, t, _ = L.command(1.0)                    # no image for 1 s
    assert (f, t) == (0.0, 0.0) and L.state == "NO_IMAGES"


def test_turn_or_drive_mode():
    L = FollowLogic(Params(drive_while_turning=False))
    f, t, _ = seen(L, 0.0, 3.0, 5)
    assert f > 0 and t == 0.0


def test_rgb8_with_row_padding():
    msg = SimpleNamespace(encoding="rgb8", height=2, width=3, step=12)
    raw = np.zeros((2, 12), np.uint8)
    raw[:, :9] = np.tile([255, 0, 0], 3)        # pure red in RGB, then 3 padding bytes
    msg.data = raw.tobytes()
    assert (image_to_bgr(msg)[0, 0] == [0, 0, 255]).all()


def test_vertical_edge_distance():
    corners = [[0, 0], [80, 0], [80, 100], [0, 100]]   # face turned: narrower than tall
    assert abs(distance_from_vertical_edges(corners, 1000.0, 0.15) - 1.5) < 1e-9


def test_irinas_detector_finds_erc_marker_51():
    d = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_5X5_100)
    if hasattr(cv2.aruco, "generateImageMarker"):
        m = cv2.aruco.generateImageMarker(d, 51, 200)
    else:
        m = cv2.aruco.drawMarker(d, 51, 200)
    img = cv2.cvtColor(cv2.copyMakeBorder(m, 60, 60, 60, 60, cv2.BORDER_CONSTANT, value=255),
                       cv2.COLOR_GRAY2BGR)
    det, _ = ArucoProcessor("5X5_100", marker_cm=15.0, focal=1000.0).process(img)
    assert [x.marker_id for x in det] == [51]
    assert abs(det[0].distance_cm - 1000.0 * 15.0 / 200) < 3      # 75 cm
