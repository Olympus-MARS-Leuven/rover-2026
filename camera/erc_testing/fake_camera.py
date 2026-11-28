#Simulated rover with a camera, standing among ERC 2026 landmarks (optional - replaces the
#real camera and rover until I have them).

#Landmarks are drawn like in the ERC 2026 rules (p. 38-39): 25x25x31 cm box on a pole,
#4 identical faces, white A4 panel, 15 cm 5x5 ArUco marker, IDs 51-54 here.

#Usage:
#    python3 fake_camera.py

#Listens to:  /cmd_vel              how fast to drive forward and turn - the rover moves
#Sends:       /camera/image_raw     what the camera sees
#             /camera/camera_info   image size + focal length (a real camera driver sends this too)


import math
import numpy as np
import cv2
import rclpy
from rclpy.node import Node
from sensor_msgs.msg import Image, CameraInfo
from geometry_msgs.msg import Twist

W, H = 960, 540             # image size
FOV = 60.0                  # horizontal field of view in degrees
FPS = 10.0
CAMERA_HEIGHT = 0.80        # camera height above the ground, metres

# landmark sizes from the rules, in metres
BOX_W, BOX_H = 0.25, 0.31
PANEL_W, PANEL_H = 0.210, 0.297
MARKER = 0.150
BOX_BOTTOM = 0.42           # box bottom above the ground

# the scene: (marker id, number on the label, x sideways, z forward, how much the box is turned in degrees)
LANDMARKS = [(51, 1, -0.8, 3.0, 20), (52, 2, 1.3, 5.0, -35), (53, 3, -1.8, 7.5, 45), (54, 4, 0.5, 10.0, 0)]

PX_PER_M = 2400             # texture resolution


# the rover restarts every RESTART_EVERY seconds from the next start position, so the demo loops
# (x sideways, z forward, heading in degrees: + = turned right, - = turned left)
START_POSITIONS = [(0.0, -1.0, 0), (1.5, -2.0, 45), (-1.5, -1.5, -40)]
RESTART_EVERY = 30.0 #10 was too fast


def rot_y(a):
    # rotation around the vertical axis
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def make_face(dictionary, marker_id, label):
    # draw one face of the box as an image: grey box, white A4 panel, number box, ArUco marker
    s = PX_PER_M
    face = np.full((int(BOX_H * s), int(BOX_W * s), 3), (150, 155, 160), np.uint8)
    pw, ph = int(PANEL_W * s), int(PANEL_H * s)
    px, py = (face.shape[1] - pw) // 2, (face.shape[0] - ph) // 2
    face[py:py + ph, px:px + pw] = 255
    nw, nh = int(0.15 * s), int(0.07 * s)                  # number box 150 x 70 mm
    nx, ny = px + (pw - nw) // 2, py + int(0.03 * s)
    cv2.rectangle(face, (nx, ny), (nx + nw, ny + nh), (0, 0, 0), 6)
    (tw, th), _ = cv2.getTextSize(str(label), cv2.FONT_HERSHEY_SIMPLEX, 4, 12)
    cv2.putText(face, str(label), (nx + (nw - tw) // 2, ny + (nh + th) // 2),
                cv2.FONT_HERSHEY_SIMPLEX, 4, (0, 0, 0), 12)
    m = int(MARKER * s)
    if hasattr(cv2.aruco, "generateImageMarker"):           # OpenCV >= 4.7
        marker = cv2.aruco.generateImageMarker(dictionary, marker_id, m)
    else:                                                   # OpenCV 4.6 (ROS 2 Jazzy)
        marker = cv2.aruco.drawMarker(dictionary, marker_id, m)
    mx, my = px + (pw - m) // 2, py + ph - int(0.03 * s) - m
    face[my:my + m, mx:mx + m] = cv2.cvtColor(marker, cv2.COLOR_GRAY2BGR)
    return face


class FakeCamera(Node):
    def __init__(self):
        super().__init__("fake_camera")
        f = (W / 2) / math.tan(math.radians(FOV) / 2)     # focal length in pixels
        self.K = np.array([[f, 0, W / 2], [0, f, H / 2], [0, 0, 1]])
        dictionary = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_5X5_100)
        self.landmarks = []
        for mid, label, x, z, yaw in LANDMARKS:
            self.landmarks.append((x, z, math.radians(yaw), make_face(dictionary, mid, label)))
        rng = np.random.default_rng(0)
        noise = cv2.resize(cv2.GaussianBlur(rng.normal(0, 1, (H // 4, W * 3 // 4)).astype(np.float32), (0, 0), 2), (W * 3, H))
        self.ground = np.clip(np.array([60, 105, 170], np.float32) + noise[..., None] * 18, 0, 255).astype(np.uint8)

        self.pub_image = self.create_publisher(Image, "camera/image_raw", 10)
        self.pub_info = self.create_publisher(CameraInfo, "camera/camera_info", 10)
        self.t = 0.0
        self.start = 0                 # which start position we are using
        self.restart()
        self.cmd = (0.0, 0.0)          # last speed command
        self.cmd_time = -1.0
        self.create_subscription(Twist, "cmd_vel", self.on_cmd, 10)
        self.create_timer(1.0 / FPS, self.tick)
        self.get_logger().info(f"Fake camera running: {W}x{H} @ {FPS:.0f} fps, focal {f:.0f} px")

    def restart(self):
        # put the rover back at a start position (x sideways, z forward, heading)
        x, z, heading = START_POSITIONS[self.start % len(START_POSITIONS)]
        self.pose = [x, z, math.radians(heading)]
        self.restart_time = self.t
        self.start += 1
        self.get_logger().info(f"Rover restarted at start position {self.start}")

    def on_cmd(self, msg):
        self.cmd = (msg.linear.x, msg.angular.z)
        self.cmd_time = self.t

    def move(self, dt):
        # drive like a rover; stop if no command came in the last 0.5 s
        forward, turn = self.cmd if self.t - self.cmd_time < 0.5 else (0.0, 0.0)
        x, z, heading = self.pose
        heading -= turn * dt            # ROS: positive turn = left, our heading: positive = right
        x += forward * math.sin(heading) * dt
        z += forward * math.cos(heading) * dt
        self.pose = [x, z, heading]

    def project(self, p):
        # pinhole camera: 3D point in front of the camera -> pixel
        uv = self.K @ p
        return uv[:2] / uv[2]

    def render(self, t):
        cx, cz, cyaw = self.pose
        R = rot_y(-cyaw)                       # world -> camera rotation
        cam = np.array([cx, 0.0, cz])

        # background: sky + orange ground that slides when the camera turns
        shift = int(-cyaw * self.K[0, 0]) % W
        img = self.ground[:, shift:shift + W].copy()
        sky = np.linspace(200, 150, H // 2)
        img[:H // 2] = np.stack([sky * 0.95, sky * 0.85, sky * 0.8], -1)[:, None, :].astype(np.uint8)

        box_y = CAMERA_HEIGHT - BOX_BOTTOM - BOX_H / 2    # box centre height (y points down)
        faces = []
        for x, z, yaw, face in self.landmarks:
            centre = np.array([x, box_y, z])
            # pole: a thin dark quad from the box down to the ground
            right = R.T @ np.array([1.0, 0, 0])
            pole = [centre + [0, BOX_H / 2, 0] - right * 0.02, centre + [0, BOX_H / 2, 0] + right * 0.02,
                    np.array([x, CAMERA_HEIGHT, z]) + right * 0.02, np.array([x, CAMERA_HEIGHT, z]) - right * 0.02]
            faces.append((np.mean([(R @ (p - cam))[2] for p in pole]) + 0.2, "pole", [R @ (p - cam) for p in pole]))
            for k in range(4):                                  # the 4 faces of the box
                Rf = rot_y(yaw + k * math.pi / 2)
                normal, side, down = Rf @ [0, 0, -1.0], Rf @ [1.0, 0, 0], np.array([0, 1.0, 0])
                fc = centre + normal * BOX_W / 2
                if np.dot(R @ normal, R @ (fc - cam)) >= 0:     # face turned away from the camera
                    continue
                corners = [fc - side * BOX_W / 2 - down * BOX_H / 2, fc + side * BOX_W / 2 - down * BOX_H / 2,
                           fc + side * BOX_W / 2 + down * BOX_H / 2, fc - side * BOX_W / 2 + down * BOX_H / 2]
                corners = [R @ (p - cam) for p in corners]
                faces.append((np.mean([p[2] for p in corners]), face, corners))

        for _, what, corners in sorted(faces, key=lambda f: -f[0]):   # far ones first
            if min(p[2] for p in corners) < 0.1:
                continue
            dst = np.float32([self.project(p) for p in corners])
            if isinstance(what, str):
                cv2.fillConvexPoly(img, dst.astype(np.int32), (40, 70, 110))
                continue
            x0, y0 = np.maximum(np.floor(dst.min(0)).astype(int), 0)
            x1, y1 = np.minimum(np.ceil(dst.max(0)).astype(int) + 1, [W, H])
            if x1 - x0 < 2 or y1 - y0 < 2:
                continue
            fh, fw = what.shape[:2]
            M = cv2.getPerspectiveTransform(np.float32([[0, 0], [fw, 0], [fw, fh], [0, fh]]), (dst - [x0, y0]).astype(np.float32))
            warped = cv2.warpPerspective(what, M, (x1 - x0, y1 - y0), flags=cv2.INTER_AREA)
            mask = cv2.warpPerspective(np.full((fh, fw), 255, np.uint8), M, (x1 - x0, y1 - y0)) > 127
            img[y0:y1, x0:x1][mask] = warped[mask]

        # make it look like a real camera: slight blur, brightness changes, noise
        img = cv2.GaussianBlur(img, (3, 3), 0.8).astype(np.float32) * (0.85 + 0.15 * math.sin(t * 0.7))
        # img += np.random.normal(0, 6, img.shape)
        return np.clip(img, 0, 255).astype(np.uint8)

    def tick(self):
        if self.t - self.restart_time > RESTART_EVERY:   # loop the demo
            self.restart()
        self.move(1.0 / FPS)
        frame = self.render(self.t)
        self.t += 1.0 / FPS
        stamp = self.get_clock().now().to_msg()

        msg = Image()
        msg.header.stamp, msg.header.frame_id = stamp, "camera"
        msg.height, msg.width, msg.encoding, msg.step = H, W, "bgr8", W * 3
        msg.data = frame.tobytes()
        self.pub_image.publish(msg)

        info = CameraInfo()
        info.header = msg.header
        info.height, info.width = H, W
        info.k = self.K.flatten().tolist()
        self.pub_info.publish(info)


def main():
    rclpy.init()
    node = FakeCamera()
    try:
        rclpy.spin(node)
    except KeyboardInterrupt:
        pass
    node.destroy_node()
    if rclpy.ok():
        rclpy.shutdown()


if __name__ == "__main__":
    main()
