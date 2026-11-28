# Core ArUco processing. Knows nothing about cameras, files or ROS 2.
# OG file i made. Changes for the ROS 2 marked "CHANGED"):
#   - works on OpenCV 4.6 too (that is what ROS 2 Jazzy on Ubuntu 24.04 ships)
#   - the per-frame print is optional (verbose=False by default)
# For ERC use: ArucoProcessor("5X5_100", marker_cm=15.0, focal=<fx from camera calibration>)

from dataclasses import dataclass
import cv2
import numpy as np


@dataclass
class Detection:
    marker_id: int
    corners: np.ndarray  # shape (4, 2): pixel coordinates, clockwise from top-left
    center: tuple        # (x, y) in pixels
    side_px: float
    distance_cm: float = None


class ArucoProcessor:
    def __init__(self, dict_name: str = "4X4_50", marker_cm: float = 9.75, focal: float = None,
                 verbose: bool = False):
        self.marker_cm = marker_cm
        self.focal = focal
        self.verbose = verbose  # CHANGED: printing every frame is optional
        dict_id = getattr(cv2.aruco, "DICT_" + dict_name.upper(), None)
        if dict_id is None:
            raise ValueError(f"Unknown ArUco dictionary: {dict_name}")
        dictionary = cv2.aruco.getPredefinedDictionary(dict_id)
        # CHANGED: OpenCV >= 4.7 has ArucoDetector; OpenCV 4.6 (ROS 2 Jazzy) has the old API
        if hasattr(cv2.aruco, "ArucoDetector"):
            detector = cv2.aruco.ArucoDetector(dictionary, cv2.aruco.DetectorParameters())
            self._detect = detector.detectMarkers
        else:
            params = cv2.aruco.DetectorParameters_create()
            self._detect = lambda gray: cv2.aruco.detectMarkers(gray, dictionary, parameters=params)

    def process(self, frame: np.ndarray):
        # Detect markers in a BGR frames
        # Returns (detections, annotated_frame). The input frame is not modified.
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        corners, ids, _ = self._detect(gray)

        detections = []
        annotated = frame.copy()
        if ids is not None:
            cv2.aruco.drawDetectedMarkers(annotated, corners, ids)
            for c, i in zip(corners, ids.flatten()):
                pts = c.reshape(4, 2)
                cx, cy = pts.mean(axis=0)

                sides = [np.linalg.norm(pts[k] - pts[(k + 1) % 4]) for k in range(4)]
                side_px = sum(sides) / 4

                distance_cm = None
                if self.focal is not None:
                    distance_cm = self.focal * self.marker_cm / side_px
                    cv2.putText(annotated, f"{distance_cm:.0f} cm", (int(cx), int(cy)),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)

                if self.verbose:
                    print(f"id {i}: side_px = {side_px:.1f}")
                detections.append(Detection(int(i), pts, (float(cx), float(cy)),
                                            side_px, distance_cm))
        return detections, annotated

#   c = these 4 corners
#   ↓                 ↓
#   # # # # # #
#   # . # . . #
#   # # . # . #     ← i = the number these inner cells decode to
#   # # # . . #
#   # # # . # #
#   # # # # # #
#   ↑                 ↑
# id 0 example aruco marker
# 1 0 1 1
# 0 1 0 1
# 0 0 1 1
# 0 0 1 0
